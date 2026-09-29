/**
 * Recipient Media Cache Service (Phase 6D, Phase 7B.4 & Phase 7B.5)
 * Manages authenticated media downloading, temporary-file write,
 * SHA-256 checksum verification, atomic rename, SQLite cache persistence,
 * cache policy configuration, active media registry, timestamp throttling,
 * per-media operation lock coordination, LRU eviction engine,
 * low-disk space enforcement, cache budget enforcement, startup missing-file reconciliation,
 * and physical orphan cleanup.
 */

import * as FileSystem from 'expo-file-system';
import crypto from 'crypto';
import {
  saveLocalMediaCacheRecord,
  getLocalMediaCacheRecord,
  updateLocalMediaCacheStatus,
  getEvictionCandidates as getDbEvictionCandidates,
  markMediaAsNotCached,
  getOrphanCacheRecords,
  updateLastAccessedTimestamp,
  getCacheSummaryStats,
  getAllCachedMediaRecords,
  LocalMediaCacheRecord
} from '../core/storage/database';
import { SOCKET_SERVER_URL } from '../core/api/endpoints';

const MEDIA_CACHE_DIR = `${FileSystem.documentDirectory}AppStorage/media-cache/`;

export interface MediaCachePolicyConfig {
  maxCacheSizeBytes: number;      // Default: 500 MB (524,288,000 bytes)
  minFreeDiskBytes: number;       // Default: 200 MB (209,715,200 bytes)
  maxSingleFileSizeBytes: number; // Default: 100 MB (104,857,600 bytes)
  minEvictionAgeMs: number;       // Default: 5 min (300,000 ms)
  orphanCleanupAgeMs: number;     // Default: 1 hour (3,600,000 ms)
  lastAccessedThrottleMs: number; // Default: 1 minute (60,000 ms)
}

export const DEFAULT_MEDIA_CACHE_POLICY: MediaCachePolicyConfig = {
  maxCacheSizeBytes: 524_288_000,
  minFreeDiskBytes: 209_715_200,
  maxSingleFileSizeBytes: 104_857_600,
  minEvictionAgeMs: 300_000,
  orphanCleanupAgeMs: 3_600_000,
  lastAccessedThrottleMs: 60_000,
};

export interface DownloadMediaOptions {
  mediaId: string;
  expectedContentHash?: string | null;
  mimeType?: string | null;
  extension?: string | null;
  fileSize?: number | null;
  token?: string | null;
  downloadHandlerOverride?: (mediaId: string, token?: string | null) => Promise<Buffer | ArrayBuffer | string>;
}

class MediaCacheService {
  private activeDownloadLocks = new Map<string, Promise<{ localCacheUri: string; isCached: boolean }>>();
  private mediaOperationLocks = new Map<string, Promise<any>>();
  private policyConfig: MediaCachePolicyConfig = { ...DEFAULT_MEDIA_CACHE_POLICY };
  private activeMediaRegistry = new Set<string>();
  private lastAccessedUpdates = new Map<string, number>();
  private isEvictionRunning = false;

  // --- Per-Media Operation Lock Primitive ---
  private async withMediaOpLock<T>(mediaId: string, action: () => Promise<T>): Promise<T> {
    while (this.mediaOperationLocks.has(mediaId)) {
      try {
        await this.mediaOperationLocks.get(mediaId);
      } catch (e) {
        // Ignore errors from previous operations
      }
    }

    let resolveLock!: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      resolveLock = resolve;
    });

    this.mediaOperationLocks.set(mediaId, lockPromise);

    try {
      return await action();
    } finally {
      this.mediaOperationLocks.delete(mediaId);
      resolveLock();
    }
  }

  // --- Policy Configuration Methods ---
  public getCachePolicy(): MediaCachePolicyConfig {
    return { ...this.policyConfig };
  }

  public setCachePolicy(customConfig: Partial<MediaCachePolicyConfig>): MediaCachePolicyConfig {
    if (customConfig.maxCacheSizeBytes !== undefined && customConfig.maxCacheSizeBytes <= 0) {
      throw new Error('maxCacheSizeBytes must be greater than 0');
    }
    if (customConfig.minFreeDiskBytes !== undefined && customConfig.minFreeDiskBytes <= 0) {
      throw new Error('minFreeDiskBytes must be greater than 0');
    }
    if (customConfig.maxSingleFileSizeBytes !== undefined && customConfig.maxSingleFileSizeBytes <= 0) {
      throw new Error('maxSingleFileSizeBytes must be greater than 0');
    }
    this.policyConfig = {
      ...this.policyConfig,
      ...customConfig
    };
    return this.getCachePolicy();
  }

  public resetCachePolicy(): void {
    this.policyConfig = { ...DEFAULT_MEDIA_CACHE_POLICY };
  }

  // --- Active Media Registry Methods ---
  public registerActiveMedia(mediaId: string): void {
    if (mediaId) {
      this.activeMediaRegistry.add(mediaId);
    }
  }

  public async registerActiveMediaSync(mediaId: string): Promise<boolean> {
    if (!mediaId) return false;
    return await this.withMediaOpLock(mediaId, async () => {
      const record = await getLocalMediaCacheRecord(mediaId);
      if (record && record.downloadStatus === 'CACHED') {
        this.activeMediaRegistry.add(mediaId);
        await this.touchLastAccessed(mediaId);
        return true;
      }
      return false;
    });
  }

  public unregisterActiveMedia(mediaId: string): void {
    if (mediaId) {
      this.activeMediaRegistry.delete(mediaId);
    }
  }

  public isMediaActive(mediaId: string): boolean {
    return this.activeMediaRegistry.has(mediaId);
  }

  public getActiveMediaIds(): string[] {
    return Array.from(this.activeMediaRegistry);
  }

  public clearActiveMediaRegistry(): void {
    this.activeMediaRegistry.clear();
  }

  // --- Eviction Candidates Helper ---
  public async getEvictionCandidates(limit: number = 50, minEvictionAgeMs?: number): Promise<LocalMediaCacheRecord[]> {
    const ageLimit = minEvictionAgeMs !== undefined ? minEvictionAgeMs : this.policyConfig.minEvictionAgeMs;
    const candidates = await getDbEvictionCandidates(limit, ageLimit);
    return candidates.filter((c) => !this.isMediaActive(c.mediaId));
  }

  // --- Throttled Timestamp Update Helper ---
  public async touchLastAccessed(mediaId: string, now = Date.now()): Promise<boolean> {
    const lastUpdated = this.lastAccessedUpdates.get(mediaId) || 0;
    if (now - lastUpdated >= this.policyConfig.lastAccessedThrottleMs) {
      this.lastAccessedUpdates.set(mediaId, now);
      await updateLastAccessedTimestamp(mediaId, now);
      return true;
    }
    return false;
  }

  public clearTimestampThrottleCache(): void {
    this.lastAccessedUpdates.clear();
  }

  /**
   * Ensure cache directory exists
   */
  private async ensureCacheDir(): Promise<void> {
    try {
      const info = await FileSystem.getInfoAsync(MEDIA_CACHE_DIR);
      if (!info.exists) {
        await FileSystem.makeDirectoryAsync(MEDIA_CACHE_DIR, { intermediates: true });
      }
    } catch (err) {
      // Ignore if directory exists
    }
  }

  // --- LRU Eviction Engine (Phase 7B.5) ---
  public async evictMediaCandidates(
    requiredBytes: number,
    minEvictionAgeMs?: number
  ): Promise<{ evictedCount: number; reclaimedBytes: number }> {
    if (this.isEvictionRunning || requiredBytes <= 0) {
      return { evictedCount: 0, reclaimedBytes: 0 };
    }

    this.isEvictionRunning = true;
    let totalReclaimedBytes = 0;
    let totalEvictedCount = 0;

    try {
      const ageLimit = minEvictionAgeMs !== undefined ? minEvictionAgeMs : this.policyConfig.minEvictionAgeMs;
      let batchCount = 0;

      while (totalReclaimedBytes < requiredBytes && batchCount < 5) {
        batchCount++;
        const candidates = await getDbEvictionCandidates(50, ageLimit);
        if (!candidates || candidates.length === 0) break;

        let processedInBatch = 0;

        for (const candidate of candidates) {
          if (totalReclaimedBytes >= requiredBytes) break;

          const mediaId = candidate.mediaId;

          // Acquire per-media operation lock
          const reclaimed = await this.withMediaOpLock(mediaId, async () => {
            // console.log('[DEBUG] evict check:', mediaId, 'isActive:', this.isMediaActive(mediaId), 'registry:', Array.from(this.activeMediaRegistry));
            // 1. Re-check active media status inside lock
            if (this.isMediaActive(mediaId)) return 0;

            // 2. Re-check download lock
            if (this.activeDownloadLocks.has(mediaId)) return 0;

            // 3. Re-read SQLite record
            const fresh = await getLocalMediaCacheRecord(mediaId);
            if (!fresh || fresh.downloadStatus !== 'CACHED') return 0;
            if (fresh.localCacheUri !== candidate.localCacheUri) return 0;

            const now = Date.now();
            const cutoffTime = now - ageLimit;
            if (fresh.lastAccessedAt > candidate.lastAccessedAt) return 0;
            if (fresh.lastAccessedAt > cutoffTime) return 0;

            // 4. Check physical file existence & size
            const info = await FileSystem.getInfoAsync(candidate.localCacheUri);
            if (!info.exists) {
              // Missing file reconciliation
              await markMediaAsNotCached(mediaId, 'Reconciled missing file during eviction');
              return 0;
            }

            const itemSize = (info as any).size || candidate.fileSize || 0;

            // 5. Unlink physical disk file
            try {
              await FileSystem.deleteAsync(candidate.localCacheUri, { idempotent: true });
            } catch (unlinkErr) {
              console.error(`[MediaCacheService] Failed to delete file for ${mediaId}:`, unlinkErr);
              return 0;
            }

            // 6. Verify ENOENT (File Absence)
            const checkAfter = await FileSystem.getInfoAsync(candidate.localCacheUri);
            if (checkAfter.exists) {
              console.error(`[MediaCacheService] Physical file still exists after deleteAsync for ${mediaId}`);
              return 0;
            }

            // 7. Update SQLite to NOT_CACHED
            await markMediaAsNotCached(mediaId, 'Evicted by LRU policy');

            return itemSize;
          });

          if (reclaimed > 0) {
            totalReclaimedBytes += reclaimed;
            totalEvictedCount++;
            processedInBatch++;
          }
        }

        if (processedInBatch === 0) {
          break;
        }
      }

      return { evictedCount: totalEvictedCount, reclaimedBytes: totalReclaimedBytes };
    } finally {
      this.isEvictionRunning = false;
    }
  }

  // --- Cache Budget Enforcement ---
  public async enforceCacheBudget(): Promise<{ evictedCount: number; reclaimedBytes: number }> {
    const stats = await getCacheSummaryStats();
    if (stats.totalSizeBytes > this.policyConfig.maxCacheSizeBytes) {
      const overageBytes = stats.totalSizeBytes - this.policyConfig.maxCacheSizeBytes;
      return await this.evictMediaCandidates(overageBytes);
    }
    return { evictedCount: 0, reclaimedBytes: 0 };
  }

  // --- Low-Disk Space Enforcement ---
  public async enforceLowDiskSpace(requestedFileSize: number = 0): Promise<boolean> {
    try {
      const freeBytes = await FileSystem.getFreeDiskStorageAsync();
      const neededBytes = this.policyConfig.minFreeDiskBytes + requestedFileSize;

      if (freeBytes < neededBytes) {
        const targetReclaim = neededBytes - freeBytes;
        await this.evictMediaCandidates(targetReclaim, 0); // minEvictionAgeMs = 0 for urgent low-disk

        const freeBytesAfter = await FileSystem.getFreeDiskStorageAsync();
        if (freeBytesAfter < neededBytes) {
          return false;
        }
      }
      return true;
    } catch (err) {
      // If free disk storage query unavailable, default to true
      return true;
    }
  }

  // --- Startup Missing-File Reconciliation ---
  public async reconcileMissingCacheFiles(): Promise<number> {
    const records = await getAllCachedMediaRecords();
    let reconciledCount = 0;
    for (const r of records) {
      try {
        const info = await FileSystem.getInfoAsync(r.localCacheUri);
        if (!info.exists) {
          await markMediaAsNotCached(r.mediaId, 'Reconciled missing file on startup');
          reconciledCount++;
        }
      } catch (e) {
        await markMediaAsNotCached(r.mediaId, 'Reconciled missing file on startup');
        reconciledCount++;
      }
    }
    return reconciledCount;
  }

  // --- Physical Orphan & .tmp Cleanup ---
  public async cleanupOrphanCacheFiles(): Promise<{ deletedCount: number; freedBytes: number }> {
    try {
      await this.ensureCacheDir();
      const dirInfo = await FileSystem.getInfoAsync(MEDIA_CACHE_DIR);
      if (!dirInfo.exists) return { deletedCount: 0, freedBytes: 0 };

      const files = await FileSystem.readDirectoryAsync(MEDIA_CACHE_DIR);
      const now = Date.now();
      let deletedCount = 0;
      let freedBytes = 0;

      for (const file of files) {
        const filePath = `${MEDIA_CACHE_DIR}${file}`;
        try {
          const stat = await FileSystem.getInfoAsync(filePath);
          if (!stat.exists || stat.isDirectory) continue;

          const fileAgeMs = now - ((stat as any).modificationTime ? (stat as any).modificationTime * 1000 : now);
          const isTmp = file.endsWith('.tmp');

          if (isTmp) {
            if (fileAgeMs >= this.policyConfig.orphanCleanupAgeMs) {
              await FileSystem.deleteAsync(filePath, { idempotent: true });
              deletedCount++;
              freedBytes += (stat as any).size || 0;
            }
          } else {
            const mediaId = file.split('.')[0];
            if (mediaId) {
              const record = await getLocalMediaCacheRecord(mediaId);
              if ((!record || record.downloadStatus !== 'CACHED') && fileAgeMs >= this.policyConfig.orphanCleanupAgeMs) {
                await FileSystem.deleteAsync(filePath, { idempotent: true });
                deletedCount++;
                freedBytes += (stat as any).size || 0;
              }
            }
          }
        } catch (e) {
          // Ignore individual file errors
        }
      }
      return { deletedCount, freedBytes };
    } catch (err) {
      console.error('[MediaCacheService] Error cleaning up orphan files:', err);
      return { deletedCount: 0, freedBytes: 0 };
    }
  }

  /**
   * Main entry point: Retrieves cached media or triggers authenticated download with lock deduplication.
   */
  public async getOrDownloadMedia(options: DownloadMediaOptions): Promise<{ localCacheUri: string; isCached: boolean }> {
    const { mediaId, expectedContentHash, mimeType, extension, fileSize, token } = options;

    if (!mediaId) {
      throw new Error('mediaId is required for media cache retrieval');
    }

    return await this.withMediaOpLock(mediaId, async () => {
      // 0. Max Single File Size Limit Primitive Check
      if (fileSize && fileSize > this.policyConfig.maxSingleFileSizeBytes) {
        const errorMsg = `MAX_SINGLE_FILE_SIZE_EXCEEDED: Requested media file size (${fileSize} bytes) exceeds maximum allowable limit (${this.policyConfig.maxSingleFileSizeBytes} bytes)`;
        const err: any = new Error(errorMsg);
        err.code = 'MAX_SINGLE_FILE_SIZE_EXCEEDED';
        err.statusCode = 413;

        const ext = extension || (mimeType?.split('/')?.[1]) || 'png';
        const finalCachePath = `${MEDIA_CACHE_DIR}${mediaId}.${ext}`;
        await saveLocalMediaCacheRecord({
          mediaId,
          contentHash: expectedContentHash || null,
          localCacheUri: finalCachePath,
          mimeType: mimeType || null,
          fileSize,
          downloadStatus: 'PERMANENT_FAILURE',
          lastError: errorMsg,
          createdAt: Date.now(),
          lastAccessedAt: Date.now(),
        });
        throw err;
      }

      await this.ensureCacheDir();

      // 1. Check SQLite cache record & local disk file
      const existingRecord = await getLocalMediaCacheRecord(mediaId);
      const ext = extension || (mimeType?.split('/')?.[1]) || 'png';
      const finalCachePath = `${MEDIA_CACHE_DIR}${mediaId}.${ext}`;

      if (existingRecord && existingRecord.downloadStatus === 'CACHED') {
        try {
          const fileInfo = await FileSystem.getInfoAsync(existingRecord.localCacheUri || finalCachePath);
          if (fileInfo.exists) {
            // Update last_accessed_at timestamp with throttling
            this.touchLastAccessed(mediaId).catch(() => {});
            return { localCacheUri: existingRecord.localCacheUri || finalCachePath, isCached: true };
          }
        } catch (e) {
          // Local file missing on disk, fall through to re-download
        }
      }

      // Check low disk space before download
      const hasEnoughDisk = await this.enforceLowDiskSpace(fileSize || 0);
      if (!hasEnoughDisk) {
        const errorMsg = 'ENOSPC: Insufficient disk space for media download';
        const err: any = new Error(errorMsg);
        err.code = 'STORAGE_FULL';
        await saveLocalMediaCacheRecord({
          mediaId,
          contentHash: expectedContentHash || null,
          localCacheUri: finalCachePath,
          mimeType: mimeType || null,
          fileSize: fileSize || 0,
          downloadStatus: 'STORAGE_FULL',
          lastError: errorMsg,
          createdAt: Date.now(),
          lastAccessedAt: Date.now(),
        });
        throw err;
      }

      // 2. In-Memory Lock Deduplication (Prevents duplicate parallel HTTP downloads for same mediaId)
      if (this.activeDownloadLocks.has(mediaId)) {
        return await this.activeDownloadLocks.get(mediaId)!;
      }

      // 3. Create download execution task
      const downloadTask = (async () => {
        const tempPath = `${MEDIA_CACHE_DIR}${mediaId}.tmp`;

        // Save initial DOWNLOADING state to SQLite
        await saveLocalMediaCacheRecord({
          mediaId,
          contentHash: expectedContentHash || null,
          localCacheUri: finalCachePath,
          mimeType: mimeType || null,
          downloadStatus: 'DOWNLOADING',
          createdAt: Date.now(),
          lastAccessedAt: Date.now(),
        });

        try {
          let downloadedBuffer: Buffer | null = null;

          if (options.downloadHandlerOverride) {
            const raw = await options.downloadHandlerOverride(mediaId, token);
            downloadedBuffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as any);

            // Post-override Max Single File Size check
            if (downloadedBuffer.length > this.policyConfig.maxSingleFileSizeBytes) {
              const errorMsg = `MAX_SINGLE_FILE_SIZE_EXCEEDED: Downloaded buffer size (${downloadedBuffer.length} bytes) exceeds maximum limit (${this.policyConfig.maxSingleFileSizeBytes} bytes)`;
              const err: any = new Error(errorMsg);
              err.code = 'MAX_SINGLE_FILE_SIZE_EXCEEDED';
              err.statusCode = 413;
              throw err;
            }

            await FileSystem.writeAsStringAsync(tempPath, downloadedBuffer.toString('base64'), {
              encoding: FileSystem.EncodingType.Base64
            });
          } else {
            // Perform authenticated download directly to temp file
            const downloadUrl = `${SOCKET_SERVER_URL.replace(/\/$/, '')}/api/v1/media/${mediaId}`;
            const headers: Record<string, string> = {};
            if (token) {
              headers['Authorization'] = `Bearer ${token}`;
            }

            const downloadResumable = FileSystem.createDownloadResumable(
              downloadUrl,
              tempPath,
              { headers }
            );

            const result = await downloadResumable.downloadAsync();
            if (!result || result.status !== 200) {
              const status = result?.status || 500;
              if (status === 401 || status === 403) {
                const err = new Error(`Authentication/authorization rejected media download (HTTP ${status})`);
                (err as any).statusCode = status;
                throw err;
              }
              throw new Error(`Media download HTTP error ${status}`);
            }

            const base64Content = await FileSystem.readAsStringAsync(tempPath, {
              encoding: FileSystem.EncodingType.Base64
            });
            downloadedBuffer = Buffer.from(base64Content, 'base64');

            if (downloadedBuffer.length > this.policyConfig.maxSingleFileSizeBytes) {
              const errorMsg = `MAX_SINGLE_FILE_SIZE_EXCEEDED: Downloaded file size (${downloadedBuffer.length} bytes) exceeds maximum limit (${this.policyConfig.maxSingleFileSizeBytes} bytes)`;
              const err: any = new Error(errorMsg);
              err.code = 'MAX_SINGLE_FILE_SIZE_EXCEEDED';
              err.statusCode = 413;
              throw err;
            }
          }

          // 4. SHA-256 Checksum Integrity Verification
          await updateLocalMediaCacheStatus(mediaId, 'VERIFYING');

          const calculatedHash = crypto.createHash('sha256').update(downloadedBuffer!).digest('hex');

          if (expectedContentHash && calculatedHash !== expectedContentHash) {
            // Hash Mismatch → Delete temporary file immediately & mark PERMANENT_FAILURE
            try { await FileSystem.deleteAsync(tempPath, { idempotent: true }); } catch (e) { /* ignore */ }
            await updateLocalMediaCacheStatus(mediaId, 'PERMANENT_FAILURE', tempPath, 'SHA-256 checksum mismatch');
            throw new Error(`SHA-256 checksum mismatch. Expected: ${expectedContentHash}, Got: ${calculatedHash}`);
          }

          // 5. Atomic Rename / Move from .tmp to final cache path
          try {
            await FileSystem.moveAsync({ from: tempPath, to: finalCachePath });
          } catch (moveErr) {
            await FileSystem.copyAsync({ from: tempPath, to: finalCachePath });
            await FileSystem.deleteAsync(tempPath, { idempotent: true });
          }

          // 6. Update SQLite cache record to CACHED
          await saveLocalMediaCacheRecord({
            mediaId,
            contentHash: calculatedHash,
            localCacheUri: finalCachePath,
            mimeType: mimeType || null,
            fileSize: downloadedBuffer!.length,
            downloadStatus: 'CACHED',
            createdAt: Date.now(),
            lastAccessedAt: Date.now(),
          });

          // Post-download budget enforcement check
          this.enforceCacheBudget().catch(() => {});

          return { localCacheUri: finalCachePath, isCached: true };

        } catch (err: any) {
          // Clean up temp file on failure
          try { await FileSystem.deleteAsync(tempPath, { idempotent: true }); } catch (e) { /* ignore */ }

          const errorMsg = err?.message || 'Download failed';
          const statusCode = err?.statusCode || err?.response?.status;
          const errCode = err?.code;

          if (errCode === 'MAX_SINGLE_FILE_SIZE_EXCEEDED' || errorMsg.includes('MAX_SINGLE_FILE_SIZE_EXCEEDED')) {
            console.error(`[MediaCacheService] Max single file size exceeded for ${mediaId}:`, errorMsg);
            await updateLocalMediaCacheStatus(mediaId, 'PERMANENT_FAILURE', finalCachePath, errorMsg);
          } else if (errCode === 'STORAGE_FULL' || errorMsg.includes('ENOSPC') || errorMsg.includes('storage') || errorMsg.includes('disk full')) {
            console.error(`[MediaCacheService] Low disk space / STORAGE_FULL for ${mediaId}:`, errorMsg);
            await updateLocalMediaCacheStatus(mediaId, 'STORAGE_FULL', finalCachePath, errorMsg);
          } else if (statusCode === 401 || statusCode === 403 || errorMsg.includes('checksum mismatch') || statusCode === 400) {
            console.error(`[MediaCacheService] Permanent error downloading ${mediaId}:`, errorMsg);
            await updateLocalMediaCacheStatus(mediaId, 'PERMANENT_FAILURE', finalCachePath, errorMsg);
          } else {
            console.warn(`[MediaCacheService] Transient error downloading ${mediaId}:`, errorMsg);
            await updateLocalMediaCacheStatus(mediaId, 'TRANSIENT_FAILURE', finalCachePath, errorMsg);
          }
          throw err;
        }
      })();

      this.activeDownloadLocks.set(mediaId, downloadTask);

      try {
        return await downloadTask;
      } finally {
        this.activeDownloadLocks.delete(mediaId);
      }
    });
  }

  public resetLocksForTesting(): void {
    this.activeDownloadLocks.clear();
    this.mediaOperationLocks.clear();
    this.activeMediaRegistry.clear();
    this.lastAccessedUpdates.clear();
    this.policyConfig = { ...DEFAULT_MEDIA_CACHE_POLICY };
    this.isEvictionRunning = false;
  }
}

export const mediaCacheService = new MediaCacheService();
