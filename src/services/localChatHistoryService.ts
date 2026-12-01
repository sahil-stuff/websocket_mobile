/**
 * Local Chat History Read Service
 * Provides controlled, feature-flagged, cursor-paginated local SQLite reads.
 */

import { getMigrationState, getLocalMessagesCursor, LocalMessage } from '../core/storage/database';

export type LocalReadStatus = 'LOCAL_SUCCESS' | 'LOCAL_EMPTY' | 'LOCAL_UNAVAILABLE' | 'LOCAL_ERROR';

export interface LocalReadOptions {
  limit?: number;
  cursor?: {
    timestamp: number;
    id: string;
  };
}

export interface LocalReadResult {
  status: LocalReadStatus;
  messages: any[];
  source: 'SQLITE' | 'NONE';
  nextCursor?: { timestamp: number; id: string } | null;
  hasMore: boolean;
  reason?: string;
}

/**
 * Maps a SQLite LocalMessage to the application UI ChatMessage model.
 */
export function mapLocalToUiMessage(lm: LocalMessage): any {
  return {
    _id: lm.id,
    chat: lm.chatId,
    sender: lm.senderId,
    content: lm.content || '',
    type: lm.type || 'text',
    mediaUrl: lm.mediaUrl || '',
    status: lm.status || 'delivered',
    createdAt: new Date(lm.timestamp).toISOString(),
  };
}

/**
 * Retrieves local chat history from SQLite only when migration status is COMPLETED.
 * Uses deterministic cursor pagination based on (timestamp DESC, id DESC).
 */
export async function getLocalChatMessages(
  chatId: string,
  options?: LocalReadOptions
): Promise<LocalReadResult> {
  if (!chatId) {
    return {
      status: 'LOCAL_UNAVAILABLE',
      messages: [],
      source: 'NONE',
      hasMore: false,
      reason: 'Missing chatId'
    };
  }

  try {
    // 1. Verify Migration State
    const state = await getMigrationState(chatId);

    if (!state || state.status !== 'COMPLETED') {
      console.log(`[LocalChatHistoryService] Chat ${chatId} migration state is '${state?.status || 'NOT_STARTED'}'. Local history unavailable.`);
      return {
        status: 'LOCAL_UNAVAILABLE',
        messages: [],
        source: 'NONE',
        hasMore: false,
        reason: `Migration status is ${state?.status || 'NOT_STARTED'}`
      };
    }

    // 2. Fetch Bounded Messages from SQLite using Cursor Pagination
    const limit = options?.limit || 50;
    const rawLocalMessages = await getLocalMessagesCursor(chatId, limit + 1, options?.cursor);

    const hasMore = rawLocalMessages.length > limit;
    const pagedMessages = hasMore ? rawLocalMessages.slice(0, limit) : rawLocalMessages;

    // 3. Map to UI ChatMessage DTOs
    const uiMessages = pagedMessages.map(mapLocalToUiMessage);

    // 4. Calculate Next Cursor
    let nextCursor: { timestamp: number; id: string } | null = null;
    if (hasMore && pagedMessages.length > 0) {
      const lastMsg = pagedMessages[pagedMessages.length - 1];
      nextCursor = {
        timestamp: lastMsg.timestamp || Date.now(),
        id: lastMsg.id
      };
    }

    if (uiMessages.length === 0) {
      return {
        status: 'LOCAL_EMPTY',
        messages: [],
        source: 'SQLITE',
        hasMore: false,
        reason: 'Empty conversation (migration completed with 0 messages)'
      };
    }

    return {
      status: 'LOCAL_SUCCESS',
      messages: uiMessages,
      source: 'SQLITE',
      nextCursor,
      hasMore
    };
  } catch (err: any) {
    console.error(`[LocalChatHistoryService] Error reading local chat history for ${chatId}:`, err);
    return {
      status: 'LOCAL_ERROR',
      messages: [],
      source: 'NONE',
      hasMore: false,
      reason: err.message || 'SQLite read error'
    };
  }
}
