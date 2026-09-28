/**
 * Recipient Media Cache Service (Phase 6D & Phase 7B.4)
 * Manages authenticated media downloading, temporary-file write,
 * SHA-256 checksum verification, atomic rename, SQLite cache persistence,
 * cache policy configuration, active media registry, and timestamp throttling.
 */

import * as FileSystem from 'expo-file-system';
import crypto from 'crypto';
import {
  saveLocalMediaCacheRecord,
  getLocalMediaCacheRecord,
  updateLocalMediaCacheStatus,
  getEvictionCandidates as getDbEvictionCandidates,
  updateLastAccessedTimestamp,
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
  private policyConfig: MediaCachePolicyConfig = { ...DEFAULT_MEDIA_CACHE_POLICY };
  private activeMediaRegistry = new Set<string>();
  private lastAccessedUpdates = new Map<string, number>();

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

  // --- Eviction Candidates Helper (Phase 7B.4 candidate selection, filtered against active media) ---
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

  /**
   * Main entry point: Retrieves cached media or triggers authenticated download with lock deduplication.
   */
  public async getOrDownloadMedia(options: DownloadMediaOptions): Promise<{ localCacheUri: string; isCached: boolean }> {
    const { mediaId, expectedContentHash, mimeType, extension, fileSize, token } = options;

    if (!mediaId) {
      throw new Error('mediaId is required for media cache retrieval');
    }

    // 0. Max Single File Size Limit Primitive Check (Pre-download)
    if (fileSize && fileSize > this.policyConfig.maxSingleFileSizeBytes) {
      const errorMsg = `MAX_SINGLE_FILE_SIZE_EXCEEDED: Requested media file size (${fileSize} bytes) exceeds maximum allowable limit (${this.policyConfig.maxSingleFileSizeBytes} bytes)`;
      const err: any = new Error(errorMsg);
      err.code = 'MAX_SINGLE_FILE_SIZE_EXCEEDED';
      err.statusCode = 413;

      // Preserve metadata in SQLite as PERMANENT_FAILURE without writing physical file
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
        } else if (errorMsg.includes('ENOSPC') || errorMsg.includes('storage') || errorMsg.includes('disk full')) {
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
  }

  public resetLocksForTesting(): void {
    this.activeDownloadLocks.clear();
    this.activeMediaRegistry.clear();
    this.lastAccessedUpdates.clear();
    this.policyConfig = { ...DEFAULT_MEDIA_CACHE_POLICY };
  }
}

export const mediaCacheService = new MediaCacheService();

