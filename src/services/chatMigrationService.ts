/**
 * Client-Side Historical Message Migration Runner
 * 
 * Safely migrates legacy MongoDB chat history into local SQLite storage via
 * GET /api/messages/migrate. Resumable, idempotent, atomic, and SHA-256 checksum verified.
 */

import {
  getMigrationState,
  saveMigrationBatchAtomic,
  setMigrationFailedState,
  deleteLocalChatAtomic,
  LocalMessage,
  MigrationState
} from '../core/storage/database';
import { axiosClient } from '../core/api/axiosClient';

/**
 * Pure JavaScript SHA-256 implementation for cross-platform checksum verification
 */
export function sha256Hex(input: string): string {
  // Convert any UTF-8 string to 8-bit byte string to match crypto.createHash('sha256')
  let ascii = unescape(encodeURIComponent(input));
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiLength = ascii.length;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isPrime = (n: number) => {
    for (let factor = 2, factorSq = 4; factorSq <= n; factor++, factorSq = factor * factor) {
      if (n % factor === 0) return false;
    }
    return true;
  };

  let candidate = 2;
  while (primeCounter < 64) {
    if (isPrime(candidate)) {
      if (primeCounter < 8) {
        hash[primeCounter] = (mathPow(candidate, 1 / 2) * maxWord) | 0;
      }
      k[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter++;
    }
    candidate++;
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << ((3 - (i % 4)) * 8);
  }
  words[words.length] = (asciiLength * 8 / maxWord) | 0;
  words[words.length] = (asciiLength * 8) | 0;

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
      w[i] = (i < 16) ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0;

      const temp1 = hash[7] + (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) +
        ((hash[4] & hash[5]) ^ (~hash[4] & hash[6])) + k[i] + (w[i] | 0);
      const temp2 = (rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) +
        ((hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]));

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j >= 0; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Calculates SHA-256 checksum over canonical message string batch
 */
export function calculateBatchChecksum(messages: any[]): string {
  const canonicalString = messages.map(m => {
    const idStr = (m._id || m.id).toString();
    const createdAtStr = new Date(m.createdAt || m.timestamp).toISOString();
    const contentStr = m.content || '';
    const senderStr = typeof m.sender === 'object' ? (m.sender._id || m.sender.id || '').toString() : (m.sender || m.senderId || '').toString();
    return `${idStr}|${createdAtStr}|${contentStr}|${senderStr}`;
  }).join(';\n');

  return sha256Hex(canonicalString);
}

export const YIELD_BETWEEN_BATCHES_MS = 50;

export async function yieldControlToEventLoop(delayMs = YIELD_BETWEEN_BATCHES_MS): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

export type MigrationErrorCategory = 'TRANSIENT' | 'PERMANENT' | 'AUTH';

export function classifyMigrationError(err: any): { category: MigrationErrorCategory; isTransient: boolean } {
  const status = err?.response?.status || err?.status;
  const message = (err?.message || '').toLowerCase();

  if (status === 401 || status === 403) {
    return { category: 'AUTH', isTransient: false };
  }

  if (
    message.includes('checksum') ||
    message.includes('schema') ||
    message.includes('invalid data') ||
    message.includes('database_corruption') ||
    status === 400 ||
    status === 422
  ) {
    return { category: 'PERMANENT', isTransient: false };
  }

  return { category: 'TRANSIENT', isTransient: true };
}

export interface MigrationResult {
  success: boolean;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'FAILED' | 'LOCKED' | 'TRANSIENT_ERROR' | 'PERMANENT_ERROR';
  migratedCount: number;
  message?: string;
  errorCategory?: MigrationErrorCategory;
}

const activeMigrationLocks = new Set<string>();

/**
 * Migration Runner for a single Chat ID
 * 
 * Fetches batches from GET /api/messages/migrate, verifies SHA-256 checksums,
 * and atomically persists batch records and cursor updates into SQLite.
 */
export async function migrateChatHistory(
  chatId: string,
  fetchFn?: (url: string) => Promise<any>
): Promise<MigrationResult> {
  if (!chatId) {
    throw new Error('Chat ID is required for history migration');
  }

  if (activeMigrationLocks.has(chatId)) {
    console.warn(`[MigrationRunner] Migration already active for chat: ${chatId}. Aborting concurrent call.`);
    return {
      success: false,
      status: 'LOCKED',
      migratedCount: 0,
      message: 'Concurrent migration already in progress for this chatId.'
    };
  }

  activeMigrationLocks.add(chatId);
  let totalMigratedInSession = 0;

  try {
    console.log(`[MigrationRunner] Starting/Resuming migration for chat: ${chatId}`);

    // 1. Fetch current migration state
    const state = await getMigrationState(chatId);
    if (state?.status === 'COMPLETED') {
      console.log(`[MigrationRunner] Chat ${chatId} is already fully COMPLETED.`);
      return {
        success: true,
        status: 'COMPLETED',
        migratedCount: state.migratedCount,
        message: 'Chat history already fully migrated.'
      };
    }

    let cursor: string | null = state?.nextCursor || null;

    while (true) {
      let url = `/messages/migrate?chatId=${encodeURIComponent(chatId)}&limit=100`;
      if (cursor) {
        url += `&cursor=${encodeURIComponent(cursor)}`;
      }

      console.log(`[MigrationRunner] Fetching batch from ${url}...`);

      let responseData: any;
      if (fetchFn) {
        responseData = await fetchFn(url);
      } else {
        const response = await axiosClient.get(url);
        responseData = response.data;
      }

      if (!responseData || !responseData.success || !responseData.data) {
        throw new Error(`Invalid migration API response structure`);
      }

      const batch = responseData.data;
      const { batchSize, hasMore, nextCursor, checksum, messages } = batch;

      console.log(`[MigrationRunner] Batch received. Count: ${batchSize}, hasMore: ${hasMore}`);

      // Handle Empty Chat Edge Case
      if (batchSize === 0 && !hasMore) {
        console.log(`[MigrationRunner] Empty chat migration complete for ${chatId}.`);
        await saveMigrationBatchAtomic(chatId, [], {
          status: 'COMPLETED',
          nextCursor: null,
          batchCount: 0,
          checksum: checksum || ''
        });
        return {
          success: true,
          status: 'COMPLETED',
          migratedCount: (state?.migratedCount || 0) + totalMigratedInSession
        };
      }

      // 2. Checksum Integrity Verification
      const localChecksum = calculateBatchChecksum(messages);
      if (localChecksum !== checksum) {
        console.error(`[MigrationRunner] Checksum mismatch! Server: ${checksum}, Client: ${localChecksum}`);
        await setMigrationFailedState(chatId, 'Checksum mismatch');
        return {
          success: false,
          status: 'PERMANENT_ERROR',
          errorCategory: 'PERMANENT',
          migratedCount: (state?.migratedCount || 0) + totalMigratedInSession,
          message: `Checksum mismatch on batch. Expected ${checksum}, computed ${localChecksum}`
        };
      }

      console.log(`[MigrationRunner] Checksum verified successfully: ${checksum}`);

      // 3. Format messages for Local SQLite Schema
      const localMessages: LocalMessage[] = messages.map((m: any) => ({
        id: (m._id || m.id).toString(),
        chatId: chatId,
        senderId: typeof m.sender === 'object' ? (m.sender._id || m.sender.id).toString() : m.sender.toString(),
        content: m.content || '',
        type: m.type || 'text',
        mediaUrl: m.mediaUrl || '',
        status: 'delivered',
        timestamp: new Date(m.createdAt || m.timestamp).getTime()
      }));

      // 4. Advance State & Persist Batch Atomically
      const nextStatus = hasMore ? 'IN_PROGRESS' : 'COMPLETED';
      const nextCur = hasMore ? nextCursor : null;

      await saveMigrationBatchAtomic(chatId, localMessages, {
        status: nextStatus,
        nextCursor: nextCur,
        batchCount: localMessages.length,
        checksum: localChecksum
      });

      totalMigratedInSession += localMessages.length;
      cursor = nextCur;

      console.log(`[MigrationRunner] Batch persisted atomically. Total session migrated: ${totalMigratedInSession}`);

      if (!hasMore) {
        console.log(`[MigrationRunner] Final batch reached. Chat ${chatId} status set to COMPLETED.`);
        break;
      }

      // Yield control back to React Native JS event loop between batches
      await yieldControlToEventLoop();
    }

    const finalState = await getMigrationState(chatId);
    return {
      success: true,
      status: 'COMPLETED',
      migratedCount: finalState?.migratedCount || totalMigratedInSession
    };

  } catch (err: any) {
    console.error(`[MigrationRunner] Error during migration of chat ${chatId}:`, err);
    const errStatus = err?.response?.status || err?.status;
    const errCode = err?.response?.data?.code || err?.code;
    if (errStatus === 410 || errCode === 'CHAT_DELETED' || (err?.message || '').includes('CHAT_DELETED')) {
      console.warn(`[MigrationRunner] Chat ${chatId} has been permanently deleted on server. Purging local data.`);
      await deleteLocalChatAtomic(chatId);
      return {
        success: false,
        status: 'PERMANENT_ERROR',
        errorCategory: 'PERMANENT',
        migratedCount: 0,
        message: 'Chat has been permanently deleted on server'
      };
    }

    const { category, isTransient } = classifyMigrationError(err);

    if (isTransient) {
      console.warn(`[MigrationRunner] Transient error for chat ${chatId}. Preserving cursor for retry.`);
      return {
        success: false,
        status: 'TRANSIENT_ERROR',
        errorCategory: category,
        migratedCount: totalMigratedInSession,
        message: err.message || 'Transient network error'
      };
    } else {
      console.error(`[MigrationRunner] Permanent error for chat ${chatId}. Setting status to FAILED.`);
      await setMigrationFailedState(chatId, err.message || 'Permanent Error');
      return {
        success: false,
        status: 'PERMANENT_ERROR',
        errorCategory: category,
        migratedCount: totalMigratedInSession,
        message: err.message || 'Permanent failure'
      };
    }
  } finally {
    activeMigrationLocks.delete(chatId);
  }
}
