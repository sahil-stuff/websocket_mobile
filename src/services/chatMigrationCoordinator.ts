/**
 * Background Chat Migration Coordinator
 * Orchestrates controlled, resumable, background-friendly SQLite migrations.
 */

import { getMigrationState } from '../core/storage/database';
import { migrateChatHistory, MigrationResult } from './chatMigrationService';
import { getSessionContext, isSessionCurrent, registerWorker } from '../core/auth/sessionLifecycle';

export const MAX_CONCURRENT_MIGRATIONS = 1;

class ChatMigrationCoordinator {
  private pendingQueue: string[] = [];
  private activeJobs = new Set<string>();
  private completedChats = new Set<string>();
  private failedPermanentChats = new Set<string>();
  private isRunning = false;
  private networkOnline = true;
  private customFetchFn?: (url: string) => Promise<any>;

  constructor() {
    this.pendingQueue = [];
    this.activeJobs = new Set<string>();
    this.completedChats = new Set<string>();
    this.failedPermanentChats = new Set<string>();
  }

  public setCustomFetchFn(fetchFn?: (url: string) => Promise<any>): void {
    this.customFetchFn = fetchFn;
  }

  /**
   * Set network connectivity status (for testing or NetInfo updates)
   */
  public setNetworkStatus(online: boolean): void {
    this.networkOnline = online;
    console.log(`[Coordinator] Network status updated: online=${online}`);
    if (online) {
      this.processQueue();
    }
  }

  public isOnline(): boolean {
    return this.networkOnline;
  }

  /**
   * Enqueues eligible chat IDs for background migration.
   * Deduplicates against active, pending, completed, and permanently failed chats.
   */
  public async enqueueChats(chatIds: string[]): Promise<void> {
    if (!chatIds || chatIds.length === 0) return;

    for (const chatId of chatIds) {
      if (!chatId) continue;

      // Deduplication rules
      if (this.completedChats.has(chatId)) continue;
      if (this.failedPermanentChats.has(chatId)) continue;
      if (this.activeJobs.has(chatId)) continue;
      if (this.pendingQueue.includes(chatId)) continue;

      // Check persisted SQLite migration state
      try {
        const state = await getMigrationState(chatId);
        if (state?.status === 'COMPLETED') {
          this.completedChats.add(chatId);
          continue;
        }
        if (state?.status === 'FAILED') {
          // If already permanently failed in SQLite, skip
          this.failedPermanentChats.add(chatId);
          continue;
        }
      } catch (err) {
        console.warn(`[Coordinator] Error checking migration state for ${chatId}:`, err);
      }

      // Re-verify pending and active to prevent race conditions
      if (!this.pendingQueue.includes(chatId) && !this.activeJobs.has(chatId)) {
        this.pendingQueue.push(chatId);
      }
    }

    console.log(`[Coordinator] Queue updated. Pending: [${this.pendingQueue.join(', ')}], Active: ${this.activeJobs.size}`);
    this.processQueue();
  }

  /**
   * Main Queue Execution Loop with Bounded Concurrency (MAX_CONCURRENT_MIGRATIONS = 1)
   */
  public async processQueue(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    const { accountId: capturedAccountId, generation: capturedGen } = getSessionContext();

    try {
      while (this.pendingQueue.length > 0 && this.activeJobs.size < MAX_CONCURRENT_MIGRATIONS) {
        if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
          break;
        }
        if (!this.networkOnline) {
          console.warn('[Coordinator] Network offline. Pausing background migration processing.');
          break;
        }

        const chatId = this.pendingQueue.shift();
        if (!chatId) continue;

        if (this.activeJobs.has(chatId) || this.completedChats.has(chatId) || this.failedPermanentChats.has(chatId)) {
          continue;
        }

        this.activeJobs.add(chatId);
        console.log(`[Coordinator] Starting migration for chat: ${chatId}. Active jobs: ${this.activeJobs.size}`);

        const runJob = () => this.runSingleMigration(chatId, capturedAccountId, capturedGen);
        const tracked = capturedAccountId
          ? registerWorker(`migration:${chatId}`, capturedGen, runJob)
          : runJob();

        tracked.finally(() => {
          if (!capturedAccountId || isSessionCurrent(capturedAccountId, capturedGen)) {
            this.activeJobs.delete(chatId);
            setImmediate(() => this.processQueue());
          }
        });
      }
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Executes a single chat migration job and categorizes results.
   */
  private async runSingleMigration(
    chatId: string,
    capturedAccountId: string | null = null,
    capturedGen: number = 0
  ): Promise<MigrationResult> {
    try {
      const result = await migrateChatHistory(chatId, this.customFetchFn);

      if (capturedAccountId && !isSessionCurrent(capturedAccountId, capturedGen)) {
        return {
          success: false,
          status: 'TRANSIENT_ERROR',
          migratedCount: 0,
          message: 'Migration superseded by account switch',
        };
      }

      if (result.status === 'COMPLETED') {
        this.completedChats.add(chatId);
        console.log(`[Coordinator] Migration COMPLETED for chat ${chatId}`);
      } else if (result.status === 'PERMANENT_ERROR' || result.errorCategory === 'PERMANENT' || result.errorCategory === 'AUTH') {
        this.failedPermanentChats.add(chatId);
        console.error(`[Coordinator] Migration PERMANENTLY FAILED for chat ${chatId}: ${result.message}`);
      } else if (result.status === 'TRANSIENT_ERROR' || result.errorCategory === 'TRANSIENT') {
        console.warn(`[Coordinator] Transient error for chat ${chatId}. Cursor preserved. Will retry on future pass.`);
      }

      return result;
    } catch (err: any) {
      console.error(`[Coordinator] Unexpected exception migrating chat ${chatId}:`, err);
      return {
        success: false,
        status: 'TRANSIENT_ERROR',
        migratedCount: 0,
        message: err.message || 'Coordinator execution error'
      };
    }
  }

  /**
   * Diagnostic Accessors
   */
  public getPendingQueue(): string[] {
    return [...this.pendingQueue];
  }

  public getActiveJobs(): string[] {
    return Array.from(this.activeJobs);
  }

  public getCompletedChats(): string[] {
    return Array.from(this.completedChats);
  }

  public getFailedPermanentChats(): string[] {
    return Array.from(this.failedPermanentChats);
  }

  public resetForAccountSwitch(): void {
    this.pendingQueue = [];
    this.activeJobs.clear();
    this.completedChats.clear();
    this.failedPermanentChats.clear();
    this.isRunning = false;
  }

  public resetStateForTesting(): void {
    this.resetForAccountSwitch();
    this.networkOnline = true;
  }
}

export const chatMigrationCoordinator = new ChatMigrationCoordinator();
