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
  saveOutboxReconcileEntry,
  getOutboxReconcileEntries,
  removeOutboxReconcileEntry,
  LocalOutboxItem,
  DbOperationOptions
} from '../core/storage/database';
import { socketClient } from '../core/socket/socketClient';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';
import { getSessionContext, isSessionCurrent, registerWorker } from '../core/auth/sessionLifecycle';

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
    nextAttemptAt?: number | null,
    dbOpts?: DbOperationOptions
  ): Promise<boolean> {
    try {
      await updateOutboxItemStatus(messageId, status, errorMsg, nextAttemptAt, dbOpts);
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
    failedPersistIds?: Set<string>,
    dbOpts?: DbOperationOptions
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
        // Build FormData payload with magic-byte verification (falling back cleanly if FileSystem unavailable)
        const formData = new FormData();
        const extension = localUri.split('.').pop()?.toLowerCase() || 'bin';
        const MIME_BY_EXT: Record<string, string> = {
          png: 'image/png',
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          webp: 'image/webp',
          gif: 'image/gif',
          mp4: 'video/mp4',
          mov: 'video/quicktime',
          webm: 'video/webm',
          mp3: 'audio/mpeg',
          wav: 'audio/wav',
          m4a: 'audio/mp4',
        };
        let mimeType = MIME_BY_EXT[extension];
        if (!mimeType) {
          throw new Error(`Unsupported media file extension: ${extension}`);
        }
        try {
          const FileSystem = require('expo-file-system');
          if (typeof FileSystem?.readAsStringAsync === 'function') {
            const b64 = await FileSystem.readAsStringAsync(localUri, {
              encoding: FileSystem.EncodingType?.Base64 || 'base64',
              length: 16,
              position: 0,
            });
            if (typeof b64 === 'string' && b64.length >= 4) {
              if (b64.startsWith('iVBORw')) mimeType = 'image/png';
              else if (b64.startsWith('/9j/')) mimeType = 'image/jpeg';
              else if (b64.startsWith('R0lGOD')) mimeType = 'image/gif';
              else if (b64.startsWith('UklGR')) mimeType = 'image/webp';
            }
          }
        } catch {
          // Best-effort header sniff; retain validated allowlist MIME type
        }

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

      if (dbOpts?.expectedAccountId && dbOpts.expectedSessionGeneration !== undefined && !isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)) {
        return false;
      }

      // Persist remote mediaId atomically into SQLite & advance stage to SOCKET_SEND
      await updateOutboxMediaUploadSuccess(
        item.messageId,
        mediaId,
        contentHash,
        canonicalMediaUrl,
        payloadData,
        dbOpts
      );

      if (activeStore && (!dbOpts?.expectedAccountId || (dbOpts.expectedSessionGeneration !== undefined && isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)))) {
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
        const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', '401 Unauthorized - waiting for auth refresh', nextAttempt, dbOpts);
        if (!persisted) {
          failedPersistIds?.add(item.messageId);
        }
        if (activeStore && (!dbOpts?.expectedAccountId || (dbOpts.expectedSessionGeneration !== undefined && isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)))) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: { messageId: item.messageId, chatId: item.chatId, status: 'LOCAL_PENDING', error: 'Waiting for auth refresh' }
          });
        }
        return false;
      }

      if (isPermanentError(errorMsg) || status === 400) {
        console.error(`[OutboxService] Permanent error in Stage 1 upload for ${item.messageId}:`, errorMsg);
        const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'FAILED', errorMsg, undefined, dbOpts);
        if (!persisted) {
          failedPersistIds?.add(item.messageId);
        }
        if (activeStore && (!dbOpts?.expectedAccountId || (dbOpts.expectedSessionGeneration !== undefined && isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)))) {
          activeStore.dispatch({
            type: 'chat/messageStatusUpdated',
            payload: { messageId: item.messageId, chatId: item.chatId, status: 'FAILED', error: errorMsg }
          });
        }
        return false;
      }

      // Retryable network or 5xx error -> exponential backoff
      const nextAttempt = Date.now() + calculateBackoffMs(item.attemptCount + 1);
      const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'LOCAL_PENDING', errorMsg, nextAttempt, dbOpts);
      if (!persisted) {
        failedPersistIds?.add(item.messageId);
      }
      if (activeStore && (!dbOpts?.expectedAccountId || (dbOpts.expectedSessionGeneration !== undefined && isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)))) {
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

    const { accountId: capturedAccountId, generation: capturedGen } = getSessionContext();
    const dbOpts: DbOperationOptions | undefined = capturedAccountId
      ? { expectedAccountId: capturedAccountId, expectedSessionGeneration: capturedGen }
      : undefined;

    this.isProcessing = true;
    const failedPersistIds = new Set<string>();

    const runLoop = async () => {
      try {
        // Hydrate durable reconciliation state from per-account SQLite across restarts/crashes
        try {
          const persistedReconciles = await getOutboxReconcileEntries(dbOpts);
          for (const rec of persistedReconciles) {
            if (!this.reconcilePendingMap.has(rec.messageId)) {
              this.reconcilePendingMap.set(rec.messageId, {
                serverMessageId: rec.serverMessageId,
                clientMessageId: rec.clientMessageId,
                chatId: rec.chatId,
              });
            }
          }
        } catch {
          // Best-effort hydration; proceed with in-memory reconcilePendingMap
        }

        let shouldPauseLoop = false;
        while (!shouldPauseLoop) {
          if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
            break;
          }
          const items = await getPendingOutboxItems(dbOpts);
          if (!items || items.length === 0) {
            break;
          }
          if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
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
            if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
              shouldPauseLoop = true;
              break;
            }
            if (this.activeMessageLocks.has(item.messageId)) {
              continue; // Concurrency protection against duplicate parallel worker execution
            }

            this.activeMessageLocks.add(item.messageId);

            try {
              // Reconcile items already accepted by the server whose local SQLite update previously failed
              const pendingReconcile = this.reconcilePendingMap.get(item.messageId);
              if (pendingReconcile) {
                const persisted = await this.safeUpdateOutboxItemStatus(item.messageId, 'SERVER_ACCEPTED', undefined, undefined, dbOpts);
                if (persisted) {
                  this.reconcilePendingMap.delete(item.messageId);
                  if (typeof removeOutboxReconcileEntry === 'function') {
                    await removeOutboxReconcileEntry(item.messageId, dbOpts).catch(() => {});
                  }
                if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
              const stage1Success = await this.processStage1MediaUpload(item, activeStore, failedPersistIds, dbOpts);
              if (!stage1Success) {
                // Stage 1 failed or scheduled for retry, pause loop
                shouldPauseLoop = true;
                break;
              }
            }

            // Re-read fresh outbox item payload after Stage 1 update
            const freshItems = await getPendingOutboxItems(dbOpts);
            const currentItem = freshItems.find(i => i.messageId === item.messageId) || item;

            let payloadData: any;
            try {
              payloadData = typeof currentItem.payload === 'string' ? JSON.parse(currentItem.payload) : currentItem.payload;
            } catch (e) {
              console.error(`[OutboxService] Corrupted outbox payload for ${currentItem.messageId}. Marking FAILED.`);
              const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Corrupted payload', undefined, dbOpts);
              if (!persisted) {
                failedPersistIds.add(currentItem.messageId);
              }
              if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
                activeStore.dispatch({
                  type: 'chat/messageStatusUpdated',
                  payload: { messageId: currentItem.messageId, chatId: currentItem.chatId, status: 'FAILED' }
                });
              }
              continue;
            }

            if (!payloadData || typeof payloadData !== 'object') {
              console.error(`[OutboxService] Invalid outbox payload object for ${currentItem.messageId}. Marking FAILED.`);
              const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'FAILED', 'Invalid payload', undefined, dbOpts);
              if (!persisted) {
                failedPersistIds.add(currentItem.messageId);
              }
              if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
              const httpSuccess = await this.attemptHttpFallback(currentItem, payloadData, activeStore, failedPersistIds, dbOpts);
              if (!httpSuccess) {
                console.log('[OutboxService] HTTP fallback unavailable. Pausing Stage 2 outbox processing until reconnect.');
                shouldPauseLoop = true;
                break;
              }
              continue;
            }

            // Transition to SENDING state
            const sendingPersisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'SENDING', undefined, undefined, dbOpts);
            if (!sendingPersisted) {
              failedPersistIds.add(currentItem.messageId);
            }
            if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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

                  if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
                    resolve({ kind: 'TRANSIENT_FAILURE' });
                    return;
                  }

                  let serverAccepted = false;
                  try {
                    if (response && response.success) {
                      serverAccepted = true;
                      const serverMessageId =
                        response.messageId || response.data?.message?._id || response._id;
                      const persisted = await this.safeUpdateOutboxItemStatus(
                        currentItem.messageId,
                        'SERVER_ACCEPTED',
                        undefined,
                        undefined,
                        dbOpts
                      );
                      if (!persisted) {
                        if (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen)) {
                          const entry = {
                            serverMessageId,
                            clientMessageId,
                            chatId: currentItem.chatId
                          };
                          this.reconcilePendingMap.set(currentItem.messageId, entry);
                          if (typeof saveOutboxReconcileEntry === 'function') {
                            await saveOutboxReconcileEntry({ messageId: currentItem.messageId, ...entry }, dbOpts).catch((err) => {
                              console.warn('[OutboxService] Failed to persist outbox_reconcile entry (socket ACK):', err?.message || err);
                            });
                          }
                        }
                        failedPersistIds.add(currentItem.messageId);
                      } else if (typeof removeOutboxReconcileEntry === 'function') {
                        await removeOutboxReconcileEntry(currentItem.messageId, dbOpts).catch((err) => {
                          console.warn('[OutboxService] Failed to remove outbox_reconcile entry (socket ACK):', err?.message || err);
                        });
                      }
                      if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
                        errorMsg,
                        undefined,
                        dbOpts
                      );
                      if (!persisted) {
                        failedPersistIds.add(currentItem.messageId);
                      }
                      if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
                      nextAttempt,
                      dbOpts
                    );
                    if (!persisted) {
                      failedPersistIds.add(currentItem.messageId);
                    }
                    if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
                failedPersistIds,
                dbOpts
              );
              if (!httpSuccess) {
                const persisted = await this.safeUpdateOutboxItemStatus(
                  currentItem.messageId,
                  'FAILED',
                  'Message delivery timed out',
                  undefined,
                  dbOpts
                );
                if (!persisted) {
                  failedPersistIds.add(currentItem.messageId);
                }
                if (activeStore && (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen))) {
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
        if (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen)) {
          this.isProcessing = false;
        }
      }
    };

    if (capturedAccountId) {
      await registerWorker('outbox:processOutbox', capturedGen, runLoop);
    } else {
      await runLoop();
    }
  }

  /**
   * Direct HTTP fallback for message delivery when WebSockets are degraded or offline.
   */
  private async attemptHttpFallback(
    currentItem: LocalOutboxItem,
    payloadData: any,
    activeStore?: Store,
    failedPersistIds?: Set<string>,
    dbOpts?: DbOperationOptions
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
        if (dbOpts?.expectedAccountId && dbOpts.expectedSessionGeneration !== undefined && !isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)) {
          return false;
        }
        const persisted = await this.safeUpdateOutboxItemStatus(currentItem.messageId, 'SERVER_ACCEPTED', undefined, undefined, dbOpts);
        if (!persisted) {
          const entry = {
            serverMessageId,
            clientMessageId,
            chatId: currentItem.chatId
          };
          this.reconcilePendingMap.set(currentItem.messageId, entry);
          if (typeof saveOutboxReconcileEntry === 'function') {
            await saveOutboxReconcileEntry({ messageId: currentItem.messageId, ...entry }, dbOpts).catch((err) => {
              console.warn('[OutboxService] Failed to persist outbox_reconcile entry (HTTP fallback):', err?.message || err);
            });
          }
          failedPersistIds?.add(currentItem.messageId);
        } else if (typeof removeOutboxReconcileEntry === 'function') {
          await removeOutboxReconcileEntry(currentItem.messageId, dbOpts).catch((err) => {
            console.warn('[OutboxService] Failed to remove outbox_reconcile entry (HTTP fallback):', err?.message || err);
          });
        }
        if (activeStore && (!dbOpts?.expectedAccountId || (dbOpts.expectedSessionGeneration !== undefined && isSessionCurrent(dbOpts.expectedAccountId, dbOpts.expectedSessionGeneration)))) {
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
    const { accountId, generation } = getSessionContext();
    const dbOpts = accountId
      ? { expectedAccountId: accountId, expectedSessionGeneration: generation }
      : undefined;
    const pendingReconcile = this.reconcilePendingMap.get(messageId);
    if (pendingReconcile) {
      const persisted = await this.safeUpdateOutboxItemStatus(messageId, 'SERVER_ACCEPTED', undefined, undefined, dbOpts);
      if (persisted) {
        this.reconcilePendingMap.delete(messageId);
        await removeOutboxReconcileEntry(messageId, dbOpts).catch(() => {});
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

    await this.safeUpdateOutboxItemStatus(messageId, 'LOCAL_PENDING', null, Date.now(), dbOpts);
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

  public resetForAccountSwitch(): void {
    this.isProcessing = false;
    this.activeMessageLocks.clear();
    this.reconcilePendingMap.clear();
  }

  public resetStateForTesting(): void {
    this.resetForAccountSwitch();
    this.uploadHandlerOverride = undefined;
  }
}

export const outboxService = new OutboxService();
