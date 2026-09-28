/**
 * Chat Synchronization & Active Chat List Reconciliation Service
 * 
 * Performs delta sync via GET /api/v1/chats/deleted-sync?since=<lastSyncTimestamp>
 * and active chat list reconciliation via GET /api/v1/chats to guarantee client convergence
 * even after 30-day tombstone TTL expiration.
 */

import { getLocalConversations, deleteLocalChatAtomic } from '../core/storage/database';
import { axiosClient } from '../core/api/axiosClient';

/**
 * Syncs deleted chats since a specific timestamp via /api/v1/chats/deleted-sync
 */
export async function syncDeletedChats(sinceTimestamp?: number, fetchFn?: (url: string) => Promise<any>): Promise<number> {
  let url = '/api/v1/chats/deleted-sync';
  if (sinceTimestamp) {
    url += `?since=${new Date(sinceTimestamp).toISOString()}`;
  }

  let responseData: any;
  if (fetchFn) {
    responseData = await fetchFn(url);
  } else {
    const response = await axiosClient.get(url);
    responseData = response.data;
  }

  if (!responseData || !responseData.success || !Array.isArray(responseData.data)) {
    return 0;
  }

  const tombstones = responseData.data;
  let deletedCount = 0;

  for (const tomb of tombstones) {
    if (tomb.chatId) {
      await deleteLocalChatAtomic(tomb.chatId);
      deletedCount++;
    }
  }

  return deletedCount;
}

/**
 * Reconciles local conversations against active server chat list from GET /api/v1/chats.
 * Guarantees local SQLite cleanup for clients offline longer than the 30-day tombstone TTL.
 */
export async function reconcileActiveChats(fetchFn?: (url: string) => Promise<any>): Promise<number> {
  let url = '/api/v1/chats';

  let responseData: any;
  if (fetchFn) {
    responseData = await fetchFn(url);
  } else {
    const response = await axiosClient.get(url);
    responseData = response.data;
  }

  if (!responseData || !responseData.success || !Array.isArray(responseData.data)) {
    return 0;
  }

  const activeChats = responseData.data;
  const activeChatIds = new Set(activeChats.map((c: any) => (c._id || c.id).toString()));

  const localConversations = await getLocalConversations();
  let purgedCount = 0;

  for (const localConv of localConversations) {
    if (!activeChatIds.has(localConv.id)) {
      // Local chat missing from active server chats list
      // Verify status with server GET /api/v1/chats/:chatId
      try {
        const detailUrl = `/api/v1/chats/${encodeURIComponent(localConv.id)}`;
        if (fetchFn) {
          await fetchFn(detailUrl);
        } else {
          await axiosClient.get(detailUrl);
        }
      } catch (err: any) {
        const status = err?.response?.status || err?.status;
        if (status === 404 || status === 410) {
          console.log(`[ChatSyncService] Reconciling stale local chat ${localConv.id}: Server returned ${status}. Purging SQLite.`);
          await deleteLocalChatAtomic(localConv.id);
          purgedCount++;
        }
      }
    }
  }

  return purgedCount;
}
