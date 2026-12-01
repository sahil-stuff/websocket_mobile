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

class OutboxService {
  private isProcessing = false;
  private activeMessageLocks = new Set<string>();
  private reduxStore?: Store;
  private uploadHandlerOverride?: (item: LocalOutboxItem) => Promise<{ mediaId: string; contentHash: string }>;

  public setStore(store: Store): void {
    this.reduxStore = store;
  }

  public setUploadHandlerOverride(handler: (item: LocalOutboxItem) => Promise<{ mediaId: string; contentHash: string }>): void {
    this.uploadHandlerOverride = handler;
  }

  /**
   * Stage 1: Upload local media to Phase 6B Authenticated Media Gateway (/api/v1/media/upload)
   */
  private async processStage1MediaUpload(item: LocalOutboxItem, activeStore?: Store): Promise<boolean> {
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
        await updateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', '401 Unauthorized - waiting for auth refresh', nextAttempt);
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
        await updateOutboxItemStatus(item.messageId, 'FAILED', errorMsg);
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
      await updateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', errorMsg, nextAttempt);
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

    try {
      while (true) {
        const items = await getPendingOutboxItems();
        if (!items || items.length === 0) {
          break;
        }

        // Filter items that are not currently locked
        const actionableItems = items.filter(item => !this.activeMessageLocks.has(item.messageId));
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
            // Check if item needs Stage 1 Media Upload
            const hasLocalMedia = item.localMediaUri && !item.mediaId;
            const isMediaStage = item.stage === 'MEDIA_UPLOAD' || hasLocalMedia;

            if (isMediaStage) {
              const stage1Success = await this.processStage1MediaUpload(item, activeStore);
              if (!stage1Success) {
                // Stage 1 failed or scheduled for retry, pause loop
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
              await updateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Corrupted payload');
              if (activeStore) {
                activeStore.dispatch({
                  type: 'chat/messageStatusUpdated',
                  payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED' }
                });
              }
              continue;
            }

            // Stage 2: Socket.IO Message Delivery
            if (!isConnected) {
              console.log('[OutboxService] Socket disconnected. Attempting HTTP direct fallback for outbox item...');
              const httpSuccess = await this.attemptHttpFallback(currentItem, payloadData, activeStore);
              if (!httpSuccess) {
                console.log('[OutboxService] HTTP fallback unavailable. Pausing Stage 2 outbox processing until reconnect.');
                break;
              }
              continue;
            }

            // Transition to SENDING state
            await updateOutboxItemStatus(currentItem.messageId, 'SENDING');
            if (activeStore) {
              activeStore.dispatch({
                type: 'chat/messageStatusUpdated',
                payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'SENDING' }
              });
            }

            // Attempt Socket.IO delivery with timeout callback
            const deliverySuccess = await new Promise<boolean>((resolve) => {
              let callbackFired = false;

              const timer = setTimeout(() => {
                if (!callbackFired) {
                  callbackFired = true;
                  resolve(false);
                }
              }, 8000);

              try {
                socket.emit('chat:message', payloadData, (response: any) => {
                  if (callbackFired) return;
                  callbackFired = true;
                  clearTimeout(timer);

                  if (response && response.success) {
                    // SERVER_ACCEPTED
                    updateOutboxItemStatus(currentItem.messageId, 'SERVER_ACCEPTED').then(() => {
                      if (activeStore) {
                        activeStore.dispatch({
                          type: 'chat/messageStatusUpdated',
                          payload: {
                            messageId: currentItem.messageId,
                            chatId: currentItem.chatId,
                            status: 'SERVER_ACCEPTED',
                            serverMessageId: response.messageId
                          }
                        });
                      }
                      resolve(true);
                    });
                  } else {
                    const errorMsg = response?.error || 'Server rejected message';
                    if (isPermanentError(errorMsg)) {
                      updateOutboxItemStatus(currentItem.messageId, 'FAILED', errorMsg).then(() => {
                        if (activeStore) {
                          activeStore.dispatch({
                            type: 'chat/messageStatusUpdated',
                            payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED', error: errorMsg }
                          });
                        }
                        resolve(false);
                      });
                    } else {
                      const nextAttempt = Date.now() + calculateBackoffMs(currentItem.attemptCount + 1);
                      updateOutboxItemStatus(currentItem.messageId, 'LOCAL_PENDING', errorMsg, nextAttempt).then(() => {
                        if (activeStore) {
                          activeStore.dispatch({
                            type: 'chat/messageStatusUpdated',
                            payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'LOCAL_PENDING', error: errorMsg }
                          });
                        }
                        resolve(false);
                      });
                    }
                  }
                });
              } catch (socketErr: any) {
                if (!callbackFired) {
                  callbackFired = true;
                  clearTimeout(timer);
                  resolve(false);
                }
              }
            });

            if (!deliverySuccess) {
              // Socket delivery failed or timed out. Attempt HTTP fallback!
              const httpSuccess = await this.attemptHttpFallback(currentItem, payloadData, activeStore);
              if (!httpSuccess) {
                await updateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Message delivery timed out');
                if (activeStore) {
                  activeStore.dispatch({
                    type: 'chat/messageStatusUpdated',
                    payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED', error: 'Delivery timed out. Tap to retry.' }
                  });
                }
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
  private async attemptHttpFallback(currentItem: LocalOutboxItem, payloadData: any, activeStore?: Store): Promise<boolean> {
    try {
      if (!payloadData || typeof payloadData !== 'object') {
        return false;
      }
      const res = await axiosClient.post(ENDPOINTS.CHAT.SEND, payloadData, { timeout: 6000 });
      const serverMsg = res?.data?.data?.message || res?.data?.message;
      if (res?.data?.success && serverMsg?._id) {
        await updateOutboxItemStatus(currentItem.messageId, 'SERVER_ACCEPTED');
        if (activeStore) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: {
              messageId: currentItem.messageId,
              chatId: currentItem.chatId,
              status: 'SERVER_ACCEPTED',
              serverMessageId: serverMsg._id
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
    await updateOutboxItemStatus(messageId, 'LOCAL_PENDING', null, Date.now());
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
    this.uploadHandlerOverride = undefined;
  }
}

export const outboxService = new OutboxService();
