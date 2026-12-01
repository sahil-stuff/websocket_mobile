/**
 * Mobile Durable Outbox Manager Service
 * Manages reliable offline-first message queueing, backoff retry, and Phase 6C two-stage media outbox delivery.
 */

import { Store } from '@reduxjs/toolkit';
import {
  getPendingOutboxItems,
  updateOutboxItemStatus,
  updateOutboxMediaUploadSuccess,
  removeOutboxItem,
  LocalOutboxItem
} from '../core/storage/database';
import { socketClient } from '../core/socket/socketClient';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;

export function calculateBackoffMs(attemptCount: number): number {
  if (attemptCount <= 0) return 0;
  const backoff = Math.pow(2, attemptCount - 1) * INITIAL_BACKOFF_MS;
  return Math.min(backoff, MAX_BACKOFF_MS);
}

export function isPermanentError(errorMsg: string): boolean {
  if (!errorMsg) return false;
  const lower = errorMsg.toLowerCase();
  return (
    lower.includes('not authorized') ||
    lower.includes('chat not found') ||
    lower.includes('permission') ||
    lower.includes('invalid payload') ||
    lower.includes('schema rejection') ||
    lower.includes('unsupported file') ||
    lower.includes('exceeds maximum allowed limit') ||
    lower.includes('file not found on device')
  );
}

type SocketDeliveryOutcome =
  | { kind: 'SERVER_ACCEPTED' }
  | { kind: 'PERMANENT_FAILURE' }
  | { kind: 'TRANSIENT_FAILURE' }
  | { kind: 'FALLBACK_NEEDED' };

interface ReconcilePendingEntry {
  serverMessageId?: string;
  clientMessageId: string;
  chatId: string;
}

export class OutboxService {
  private isProcessing = false;
  private activeMessageLocks = new Set<string>();
  private reconcilePendingMap = new Map<string, ReconcilePendingEntry>();
  private reduxStore?: Store;
  private uploadHandlerOverride?: (item: LocalOutboxItem) => Promise<{ mediaId: string; contentHash: string }>;

  public setStore(store: Store): void {
    this.reduxStore = store;
  }

  public setUploadHandlerOverride(handler: (item: LocalOutboxItem) => Promise<{ mediaId: string; contentHash: string }>): void {
    this.uploadHandlerOverride = handler;
  }

  private async safeUpdateOutboxItemStatus(
    messageId: string,
    status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED',
    errorMsg?: string | null,
    nextAttemptAt?: number | null
  ): Promise<boolean> {
    try {
      await updateOutboxItemStatus(messageId, status, errorMsg, nextAttemptAt);
      return true;
    } catch (err) {
      console.error(`[OutboxService] Failed to persist outbox status '${status}' for ${messageId}:`, err);
      return false;
    }
  }

  /**
   * Stage 1: Upload local media to Phase 6B Authenticated Media Gateway (/api/v1/media/upload)
   */
  private async processStage1MediaUpload(
    item: LocalOutboxItem,
    activeStore?: Store,
    failedPersistIds?: Set<string>
  ): Promise<boolean> {
    const localUri = item.localMediaUri;
    if (!localUri) return true; // No local media to upload

    // Check if mediaId was already assigned (e.g. from previous partial attempt)
    if (item.mediaId) {
      return true; // Already uploaded!
    }

    try {
      let uploadResult: { mediaId: string; contentHash: string };

      if (this.uploadHandlerOverride) {
        uploadResult = await this.uploadHandlerOverride(item);
      } else {
        // Build FormData payload
        const formData = new FormData();
        const extension = localUri.split('.').pop()?.toLowerCase() || 'bin';
        let mimeType = 'image/png';
        if (['mp4', 'mov', 'webm'].includes(extension)) mimeType = 'video/mp4';
        else if (['mp3', 'wav', 'm4a'].includes(extension)) mimeType = 'audio/mp3';
        else if (['jpg', 'jpeg'].includes(extension)) mimeType = 'image/jpeg';

        formData.append('file', {
          uri: localUri,
          name: `upload_${Date.now()}.${extension}`,
          type: mimeType,
        } as any);

        const res = await axiosClient.post('/media/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        if (!res.data || !res.data.success || !res.data.media) {
          throw new Error(res.data?.message || 'Media gateway upload failed');
        }

        uploadResult = {
          mediaId: res.data.media.mediaId,
          contentHash: res.data.media.contentHash,
        };
      }

      const { mediaId, contentHash } = uploadResult;
      const canonicalMediaUrl = `/api/v1/media/${mediaId}`;

      // Update local outbox payload with remote mediaId & canonical url
      let payloadData: any = {};
      try {
        payloadData = typeof item.payload === 'string' ? JSON.parse(item.payload) : item.payload;
      } catch (e) {
        payloadData = {};
      }

      payloadData.mediaId = mediaId;
      payloadData.contentHash = contentHash;
      payloadData.mediaUrl = canonicalMediaUrl;
      delete payloadData.localMediaUri;

      if (payloadData.attachments && payloadData.attachments.length > 0) {
        payloadData.attachments[0].url = canonicalMediaUrl;
      } else {
        payloadData.attachments = [{ url: canonicalMediaUrl, type: payloadData.type || 'image' }];
      }

      // Persist remote mediaId atomically into SQLite & advance stage to SOCKET_SEND
      await updateOutboxMediaUploadSuccess(
        item.messageId,
        mediaId,
        contentHash,
        canonicalMediaUrl,
        payloadData
      );

      if (activeStore) {
        activeStore.dispatch({
          type: 'chat/messageStatusUpdated',
          payload: {
            messageId: item.messageId,
            chatId: item.chatId,
            status: 'MEDIA_UPLOADED',
            mediaId,
            mediaUrl: canonicalMediaUrl
          }
        });
      }

      return true;
    } catch (err: any) {
      const status = err?.response?.status || err?.status;
      const errorMsg = err?.response?.data?.message || err?.message || 'Media upload failed';

      // Correction 3: Refined 401 handling
      if (status === 401) {
        console.warn(`[OutboxService] 401 Unauthorized encountered during Stage 1 upload for ${item.messageId}. Pausing for session refresh.`);
        const nextAttempt = Date.now() + 5000;
        const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', '401 Unauthorized - waiting for auth refresh', nextAttempt);
        if (!persisted) {
          failedPersistIds?.add(item.messageId);
        }
        if (activeStore) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: { messageId: item.messageId, chatId: item.chatId, status: 'LOCAL_PENDING', error: 'Waiting for auth refresh' }
          });
        }
        return false;
      }

      if (isPermanentError(errorMsg) || status === 400) {
        console.error(`[OutboxService] Permanent error in Stage 1 upload for ${item.messageId}:`, errorMsg);
        const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'FAILED', errorMsg);
        if (!persisted) {
          failedPersistIds?.add(item.messageId);
        }
        if (activeStore) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: { messageId: item.messageId, chatId: item.chatId, status: 'FAILED', error: errorMsg }
          });
        }
        return false;
      }

      // Retryable network or 5xx error -> exponential backoff
      const nextAttempt = Date.now() + calculateBackoffMs(item.attemptCount + 1);
      const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', errorMsg, nextAttempt);
      if (!persisted) {
        failedPersistIds?.add(item.messageId);
      }
      if (activeStore) {
        activeStore.dispatch({
          type: 'chat/messageStatusUpdated',
          payload: { messageId: item.messageId, chatId: item.chatId, status: 'LOCAL_PENDING', error: errorMsg }
        });
      }
      return false;
    }
  }

  /**
   * Main Queue Processor: processes pending local outbox items in Two Stages
   */
  public async processOutbox(store?: Store): Promise<void> {
    const activeStore = store || this.reduxStore;
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    const failedPersistIds = new Set<string>();

    try {
      let shouldPauseLoop = false;
      while (!shouldPauseLoop) {
        const items = await getPendingOutboxItems();
        if (!items || items.length === 0) {
          break;
        }

        // Filter items that are not currently locked or failing persistence in this pass
        const actionableItems = items.filter(
          item => !this.activeMessageLocks.has(item.messageId) && !failedPersistIds.has(item.messageId)
        );
        if (actionableItems.length === 0) {
          break;
        }

        const socket = socketClient.getSocket();
        const isConnected = socketClient.isConnected() && socket && socket.connected;

        for (const item of actionableItems) {
          if (this.activeMessageLocks.has(item.messageId)) {
            continue; // Concurrency protection against duplicate parallel worker execution
          }

          this.activeMessageLocks.add(item.messageId);

          try {
            // Reconcile items already accepted by the server whose local SQLite update previously failed
            const pendingReconcile = this.reconcilePendingMap.get(item.messageId);
            if (pendingReconcile) {
              const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'SERVER_ACCEPTED');
              if (persisted) {
                this.reconcilePendingMap.delete(item.messageId);
                if (activeStore) {
                  activeStore.dispatch({
                    type: 'chat/messageStatusUpdated',
                    payload: {
                      messageId: item.messageId,
                      clientMessageId: pendingReconcile.clientMessageId,
                      chatId: pendingReconcile.chatId,
                      status: 'SERVER_ACCEPTED',
                      serverMessageId: pendingReconcile.serverMessageId
                    }
                  });
                }
              } else {
                failedPersistIds.add(item.messageId);
              }
              continue;
            }

            // Check if item needs Stage 1 Media Upload
            const hasLocalMedia = item.localMediaUri && !item.mediaId;
            const isMediaStage = item.stage === 'MEDIA_UPLOAD' || hasLocalMedia;

            if (isMediaStage) {
              const stage1Success = await this.processStage1MediaUpload(item, activeStore, failedPersistIds);
              if (!stage1Success) {
                // Stage 1 failed or scheduled for retry, pause loop
                shouldPauseLoop = true;
                break;
              }
            }

            // Re-read fresh outbox item payload after Stage 1 update
            const freshItems = await getPendingOutboxItems();
            const currentItem = freshItems.find(i => i.messageId === item.messageId) || item;

            let payloadData: any;
            try {
              payloadData = typeof currentItem.payload === 'string' ? JSON.parse(currentItem.payload) : currentItem.payload;
            } catch (e) {
              console.error(`[OutboxService] Corrupted outbox payload for ${currentItem.messageId}. Marking FAILED.`);
              const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Corrupted payload');
              if (!persisted) {
                failedPersistIds.add(currentItem.messageId);
              }
              if (activeStore) {
                activeStore.dispatch({
                  type: 'chat/messageStatusUpdated',
                  payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED' }
                });
              }
              continue;
            }

            if (!payloadData || typeof payloadData !== 'object') {
              console.error(`[OutboxService] Invalid outbox payload object for ${currentItem.messageId}. Marking FAILED.`);
              const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Invalid payload');
              if (!persisted) {
                failedPersistIds.add(currentItem.messageId);
              }
              if (activeStore) {
                activeStore.dispatch({
                  type: 'chat/messageStatusUpdated',
                  payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED' }
                });
              }
              continue;
            }

            const clientMessageId = payloadData.clientMessageId || currentItem.messageId;
            payloadData = {
              ...payloadData,
              clientMessageId
            };

            // Stage 2: Socket.IO Message Delivery
            if (!isConnected) {
              console.log('[OutboxService] Socket disconnected. Attempting HTTP direct fallback for outbox item...');
              const httpSuccess = await this.attemptHttpFallback(currentItem, payloadData, activeStore, failedPersistIds);
              if (!httpSuccess) {
                console.log('[OutboxService] HTTP fallback unavailable. Pausing Stage 2 outbox processing until reconnect.');
                shouldPauseLoop = true;
                break;
              }
              continue;
            }

            // Transition to SENDING state
            const sendingPersisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'SENDING');
            if (!sendingPersisted) {
              failedPersistIds.add(currentItem.messageId);
            }
            if (activeStore) {
              activeStore.dispatch({
                type: 'chat/messageStatusUpdated',
                payload: { messageId: currentItem.messageId, clientMessageId, chatId: currentItem.chatId, status: 'SENDING' }
              });
            }

            // Attempt Socket.IO delivery with timeout callback
            const deliveryOutcome = await new Promise<SocketDeliveryOutcome>((resolve) => {
              let callbackFired = false;

              const timer = setTimeout(() => {
                if (!callbackFired) {
                  callbackFired = true;
                  resolve({ kind: 'FALLBACK_NEEDED' });
                }
              }, 8000);

              try {
                socket.emit('chat:message', payloadData, async (response: any) => {
                  if (callbackFired) return;
                  callbackFired = true;
                  clearTimeout(timer);

                  let serverAccepted = false;
                  try {
                    if (response && response.success) {
                      serverAccepted = true;
                      const serverMessageId =
                        response.messageId || response.data?.message?._id || response._id;
                      const persisted = await this.safeUpdateOutboxItemStatus(
                        currentItem.messageId,
                        'SERVER_ACCEPTED'
                      );
                      if (!persisted) {
                        this.reconcilePendingMap.set(currentItem.messageId, {
                          serverMessageId,
                          clientMessageId,
                          chatId: currentItem.chatId
                        });
                        failedPersistIds.add(currentItem.messageId);
                      }
                      if (activeStore) {
                        activeStore.dispatch({
                          type: 'chat/messageStatusUpdated',
                          payload: {
                            messageId: currentItem.messageId,
                            clientMessageId,
                            chatId: currentItem.chatId,
                            status: 'SERVER_ACCEPTED',
                            serverMessageId
                          }
                        });
                      }
                      resolve({ kind: 'SERVER_ACCEPTED' });
                      return;
                    }

                    const errorMsg = response?.error || 'Server rejected message';
                    if (isPermanentError(errorMsg)) {
                      const persisted = await this.safeUpdateOutboxItemStatus(
                        currentItem.messageId,
                        'FAILED',
                        errorMsg
                      );
                      if (!persisted) {
                        failedPersistIds.add(currentItem.messageId);
                      }
                      if (activeStore) {
                        activeStore.dispatch({
                          type: 'chat/messageStatusUpdated',
                          payload: {
                            messageId: currentItem.messageId,
                            clientMessageId,
                            chatId: currentItem.chatId,
                            status: 'FAILED',
                            error: errorMsg
                          }
                        });
                      }
                      resolve({ kind: 'PERMANENT_FAILURE' });
                      return;
                    }

                    const nextAttempt = Date.now() + calculateBackoffMs(currentItem.attemptCount + 1);
                    const persisted = await this.safeUpdateOutboxItemStatus(
                      currentItem.messageId,
                      'LOCAL_PENDING',
                      errorMsg,
                      nextAttempt
                    );
                    if (!persisted) {
                      failedPersistIds.add(currentItem.messageId);
                    }
                    if (activeStore) {
                      activeStore.dispatch({
                        type: 'chat/messageStatusUpdated',
                        payload: {
                          messageId: currentItem.messageId,
                          clientMessageId,
                          chatId: currentItem.chatId,
                          status: 'LOCAL_PENDING',
                          error: errorMsg
                        }
                      });
                    }
                    resolve({ kind: 'TRANSIENT_FAILURE' });
                  } catch (callbackErr) {
                    console.error(
                      `[OutboxService] Unexpected error in socket ack handler for ${currentItem.messageId}:`,
                      callbackErr
                    );
                    resolve({ kind: serverAccepted ? 'SERVER_ACCEPTED' : 'TRANSIENT_FAILURE' });
                  }
                });
              } catch (socketErr: any) {
                if (!callbackFired) {
                  callbackFired = true;
                  clearTimeout(timer);
                  resolve({ kind: 'FALLBACK_NEEDED' });
                }
              }
            });

            if (deliveryOutcome.kind === 'FALLBACK_NEEDED') {
              // Socket delivery timed out or emit threw. Attempt HTTP fallback!
              const httpSuccess = await this.attemptHttpFallback(
                currentItem,
                payloadData,
                activeStore,
                failedPersistIds
              );
              if (!httpSuccess) {
                const persisted = await this.safeUpdateOutboxItemStatus(
                  currentItem.messageId,
                  'FAILED',
                  'Message delivery timed out'
                );
                if (!persisted) {
                  failedPersistIds.add(currentItem.messageId);
                }
                if (activeStore) {
                  activeStore.dispatch({
                    type: 'chat/messageStatusUpdated',
                    payload: {
                      messageId: currentItem.messageId,
                      clientMessageId,
                      chatId: currentItem.chatId,
                      status: 'FAILED',
                      error: 'Delivery timed out. Tap to retry.'
                    }
                  });
                }
                shouldPauseLoop = true;
                break;
              }
            }
          } finally {
            this.activeMessageLocks.delete(item.messageId);
          }
        }
      }
    } catch (err) {
      console.error('[OutboxService] Unexpected exception during outbox processing:', err);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Direct HTTP fallback for message delivery when WebSockets are degraded or offline.
   */
  private async attemptHttpFallback(
    currentItem: LocalOutboxItem,
    payloadData: any,
    activeStore?: Store,
    failedPersistIds?: Set<string>
  ): Promise<boolean> {
    try {
      if (!payloadData || typeof payloadData !== 'object') {
        return false;
      }
      const clientMessageId = payloadData.clientMessageId || currentItem.messageId;
      const requestPayload = {
        ...payloadData,
        clientMessageId
      };
      const res = await axiosClient.post(ENDPOINTS.CHAT.SEND, requestPayload, { timeout: 6000 });
      const serverMsg = res?.data?.data?.message || res?.data?.message;
      const serverMessageId = serverMsg?._id || res?.data?.messageId;
      if (res?.data?.success && serverMessageId) {
        const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'SERVER_ACCEPTED');
        if (!persisted) {
          this.reconcilePendingMap.set(currentItem.messageId, {
            serverMessageId,
            clientMessageId,
            chatId: currentItem.chatId
          });
          failedPersistIds?.add(currentItem.messageId);
        }
        if (activeStore) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: {
              messageId: currentItem.messageId,
              clientMessageId,
              chatId: currentItem.chatId,
              status: 'SERVER_ACCEPTED',
              serverMessageId
            }
          });
        }
        console.log(`[OutboxService] HTTP fallback delivered message ${currentItem.messageId} successfully.`);
        return true;
      }
      return false;
    } catch (err: any) {
      console.warn(`[OutboxService] HTTP fallback delivery failed for ${currentItem.messageId}:`, err?.message);
      return false;
    }
  }

  /**
   * Re-queues a failed message for immediate delivery retry.
   */
  public async retryMessage(messageId: string, store?: Store): Promise<void> {
    const activeStore = store || this.reduxStore;
    const pendingReconcile = this.reconcilePendingMap.get(messageId);
    if (pendingReconcile) {
      const persisted = await this.safeUpdateOutboxItemStatus(messageId, 'SERVER_ACCEPTED');
      if (persisted) {
        this.reconcilePendingMap.delete(messageId);
      }
      if (activeStore) {
        activeStore.dispatch({
          type: 'chat/messageStatusUpdated',
          payload: {
            messageId,
            clientMessageId: pendingReconcile.clientMessageId,
            chatId: pendingReconcile.chatId,
            status: 'SERVER_ACCEPTED',
            serverMessageId: pendingReconcile.serverMessageId
          }
        });
      }
      return;
    }

    await this.safeUpdateOutboxItemStatus(messageId, 'LOCAL_PENDING', null, Date.now());
    if (activeStore) {
      activeStore.dispatch({
        type: 'chat/messageStatusUpdated',
        payload: {
          messageId,
          status: 'LOCAL_PENDING',
          error: null
        }
      });
    }
    await this.processOutbox(activeStore);
  }

  public resetStateForTesting(): void {
    this.isProcessing = false;
    this.activeMessageLocks.clear();
    this.reconcilePendingMap.clear();
    this.uploadHandlerOverride = undefined;
  }
}

export const outboxService = new OutboxService();
