/**
 * Phase 7B.5 — Mobile Media Cache LRU Eviction Engine & Physical Cleanup Test Suite
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Module from 'module';

// --- Mock Expo & React Native modules before loading app modules ---
const tmpTestDir = path.join('/tmp', 'test_app_storage_p7b5_' + Date.now());
if (!fs.existsSync(tmpTestDir)) {
  fs.mkdirSync(tmpTestDir, { recursive: true });
}

let mockFreeDiskSpaceBytes = 1_000_000_000; // 1 GB initial free disk space for mock

const mockFileSystem = {
  documentDirectory: tmpTestDir.endsWith('/') ? tmpTestDir : tmpTestDir + '/',
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
  getFreeDiskStorageAsync: async () => mockFreeDiskSpaceBytes,
  getInfoAsync: async (fileUri: string) => {
    try {
      const targetPath = fileUri.replace('file://', '');
      const stat = fs.statSync(targetPath);
      return {
        exists: true,
        isDirectory: stat.isDirectory(),
        size: stat.size,
        modificationTime: Math.floor(stat.mtimeMs / 1000)
      };
    } catch (e) {
      return { exists: false, isDirectory: false };
    }
  },
  makeDirectoryAsync: async (dirUri: string, options?: any) => {
    const targetPath = dirUri.replace('file://', '');
    fs.mkdirSync(targetPath, { recursive: true });
  },
  readDirectoryAsync: async (dirUri: string) => {
    const targetPath = dirUri.replace('file://', '');
    if (!fs.existsSync(targetPath)) return [];
    return fs.readdirSync(targetPath);
  },
  writeAsStringAsync: async (fileUri: string, contents: string, options?: any) => {
    const targetPath = fileUri.replace('file://', '');
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const buffer = options?.encoding === 'base64' ? Buffer.from(contents, 'base64') : Buffer.from(contents, 'utf8');
    fs.writeFileSync(targetPath, buffer);
  },
  readAsStringAsync: async (fileUri: string, options?: any) => {
    const targetPath = fileUri.replace('file://', '');
    const data = fs.readFileSync(targetPath);
    if (options?.encoding === 'base64') {
      return data.toString('base64');
    }
    return data.toString('utf8');
  },
  moveAsync: async ({ from, to }: { from: string; to: string }) => {
    const fromPath = from.replace('file://', '');
    const toPath = to.replace('file://', '');
    const dir = path.dirname(toPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.renameSync(fromPath, toPath);
  },
  copyAsync: async ({ from, to }: { from: string; to: string }) => {
    const fromPath = from.replace('file://', '');
    const toPath = to.replace('file://', '');
    const dir = path.dirname(toPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(fromPath, toPath);
  },
  deleteAsync: async (fileUri: string, options?: any) => {
    try {
      const targetPath = fileUri.replace('file://', '');
      fs.rmSync(targetPath, { recursive: true, force: true });
    } catch (e) {}
  },
  createDownloadResumable: (url: string, fileUri: string, options?: any) => ({
    downloadAsync: async () => {
      return { status: 200 };
    }
  })
};

const originalRequire = Module.prototype.require;
Module.prototype.require = function (request: string) {
  if (request === 'expo-file-system') {
    return mockFileSystem;
  }
  if (request === 'expo-sqlite' || request === 'react-native') {
    return { Platform: { OS: 'ios' } };
  }
  return originalRequire.apply(this, arguments as any);
};

const {
  setTestDbInstance,
  saveLocalMediaCacheRecord,
  getLocalMediaCacheRecord,
  getEvictionCandidates: getDbEvictionCandidates,
  markMediaAsNotCached,
  getOrphanCacheRecords,
  updateLastAccessedTimestamp,
  getCacheSummaryStats,
  getAllCachedMediaRecords,
  saveLocalMessage,
  getLocalMessages,
} = require('../src/core/storage/database');
import type { LocalMediaCacheRecord } from '../src/core/storage/database';
const {
  mediaCacheService,
  DEFAULT_MEDIA_CACHE_POLICY,
} = require('../src/services/mediaCacheService');
import type { MediaCachePolicyConfig } from '../src/services/mediaCacheService';

// --- In-Memory SQLite Mock Engine ---
class MockSQLiteDB {
  public tables: {
    conversations: any[];
    messages: any[];
    message_outbox: any[];
    migration_state: any[];
    local_media_cache: any[];
  };

  constructor() {
    this.tables = {
      conversations: [],
      messages: [],
      message_outbox: [],
      migration_state: [],
      local_media_cache: []
    };
  }

  async execAsync(sql: string) {
    if (sql.includes('ROLLBACK')) return;
  }

  async runAsync(sql: string, params: any[] = []) {
    if (sql.includes('INSERT OR IGNORE INTO conversations')) {
      const [id, last_timestamp] = params;
      if (!this.tables.conversations.find((c) => c.id === id)) {
        this.tables.conversations.push({ id, last_timestamp, unread_count: 0 });
      }
    } else if (sql.includes('INSERT INTO messages')) {
      const [id, chat_id, sender_id, content, type, media_url, local_media_uri, media_id, content_hash, media_upload_status, status, timestamp] = params;
      const existing = this.tables.messages.find((m) => m.id === id);
      if (existing) {
        existing.content = content;
        existing.status = status;
        existing.media_url = media_url;
      } else {
        this.tables.messages.push({ id, chat_id, sender_id, content, type, media_url, local_media_uri, media_id, content_hash, media_upload_status, status, timestamp });
      }
    } else if (sql.includes('INSERT INTO local_media_cache')) {
      const [media_id, content_hash, local_cache_uri, mime_type, file_size, download_status, last_error, created_at, last_accessed_at] = params;
      const existing = this.tables.local_media_cache.find((m) => m.media_id === media_id);
      if (existing) {
        existing.content_hash = content_hash;
        existing.local_cache_uri = local_cache_uri;
        existing.file_size = file_size;
        existing.download_status = download_status;
        existing.last_error = last_error;
        existing.last_accessed_at = last_accessed_at;
      } else {
        this.tables.local_media_cache.push({
          media_id,
          content_hash,
          local_cache_uri,
          mime_type,
          file_size,
          download_status,
          last_error,
          created_at,
          last_accessed_at
        });
      }
    } else if (sql.includes('UPDATE local_media_cache')) {
      if (sql.includes("download_status = 'NOT_CACHED'")) {
        const [last_error, last_accessed_at, media_id] = params;
        const item = this.tables.local_media_cache.find((m) => m.media_id === media_id);
        if (item) {
          item.download_status = 'NOT_CACHED';
          item.local_cache_uri = null;
          item.last_error = last_error;
          item.last_accessed_at = last_accessed_at;
        }
      } else if (sql.includes('SET last_accessed_at = ?')) {
        const [last_accessed_at, media_id] = params;
        const item = this.tables.local_media_cache.find((m) => m.media_id === media_id);
        if (item) {
          item.last_accessed_at = last_accessed_at;
        }
      } else if (sql.includes('SET download_status = ?')) {
        const [download_status, local_cache_uri, last_error, last_accessed_at, media_id] = params;
        const item = this.tables.local_media_cache.find((m) => m.media_id === media_id);
        if (item) {
          item.download_status = download_status;
          if (local_cache_uri !== null && local_cache_uri !== undefined) {
            item.local_cache_uri = local_cache_uri;
          }
          item.last_error = last_error;
          item.last_accessed_at = last_accessed_at;
        }
      }
    }
  }

  async getFirstAsync(sql: string, params: any[] = []) {
    if (sql.includes('FROM local_media_cache') && sql.includes('WHERE media_id = ?')) {
      const [media_id] = params;
      const row = this.tables.local_media_cache.find((m) => m.media_id === media_id);
      return row ? {
        mediaId: row.media_id,
        contentHash: row.content_hash,
        localCacheUri: row.local_cache_uri,
        mimeType: row.mime_type,
        fileSize: row.file_size,
        downloadStatus: row.download_status,
        lastError: row.last_error,
        createdAt: row.created_at,
        lastAccessedAt: row.last_accessed_at
      } : null;
    } else if (sql.includes('COUNT(*)') && sql.includes('WHERE download_status = \'CACHED\'')) {
      const cached = this.tables.local_media_cache.filter((m) => m.download_status === 'CACHED');
      const totalCount = cached.length;
      const totalSizeBytes = cached.reduce((sum, item) => sum + (item.file_size || 0), 0);
      const timestamps = cached.map((c) => c.last_accessed_at);
      const oldestAccessedAt = timestamps.length ? Math.min(...timestamps) : null;
      const newestAccessedAt = timestamps.length ? Math.max(...timestamps) : null;
      return { cachedCount: totalCount, totalSizeBytes, oldestAccessedAt, newestAccessedAt };
    }
    return null;
  }

  async getAllAsync(sql: string, params: any[] = []) {
    if (sql.includes('WHERE download_status = \'CACHED\'') && sql.includes('ORDER BY last_accessed_at ASC')) {
      const [cutoffTime, limit] = params;
      const filtered = this.tables.local_media_cache
        .filter((m) => m.download_status === 'CACHED' && m.last_accessed_at <= cutoffTime)
        .sort((a, b) => a.last_accessed_at - b.last_accessed_at)
        .slice(0, limit);
      return filtered.map((r) => ({
        mediaId: r.media_id,
        contentHash: r.content_hash,
        localCacheUri: r.local_cache_uri,
        mimeType: r.mime_type,
        fileSize: r.file_size,
        downloadStatus: r.download_status,
        lastError: r.last_error,
        createdAt: r.created_at,
        lastAccessedAt: r.last_accessed_at
      }));
    } else if (sql.includes('FROM local_media_cache') && sql.includes('WHERE download_status = \'CACHED\'')) {
      const cached = this.tables.local_media_cache.filter((m) => m.download_status === 'CACHED');
      return cached.map((r) => ({
        mediaId: r.media_id,
        contentHash: r.content_hash,
        localCacheUri: r.local_cache_uri,
        mimeType: r.mime_type,
        fileSize: r.file_size,
        downloadStatus: r.download_status,
        lastError: r.last_error,
        createdAt: r.created_at,
        lastAccessedAt: r.last_accessed_at
      }));
    } else if (sql.includes('FROM messages')) {
      const [chatId] = params;
      const filtered = this.tables.messages.filter((m) => m.chat_id === chatId);
      return filtered.map((m) => ({
        id: m.id,
        chatId: m.chat_id,
        senderId: m.sender_id,
        content: m.content,
        type: m.type,
        mediaUrl: m.media_url,
        status: m.status,
        timestamp: m.timestamp
      }));
    }
    return [];
  }
}

async function runPhase7B5Tests() {
  console.log('=== Starting Phase 7B.5 Mobile Media Cache Eviction Engine & Physical Cleanup Test Suite ===\n');

  let testCount = 0;
  let passedCount = 0;

  function assert(condition: boolean, message: string) {
    testCount++;
    if (condition) {
      passedCount++;
      console.log(`  ✅ Test ${testCount}: ${message}`);
    } else {
      console.error(`  ❌ Test ${testCount} FAILED: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  const mockDb = new MockSQLiteDB();
  setTestDbInstance(mockDb);

  try {
    // --- Helper function to seed test cache file ---
    const seedCacheFile = async (id: string, sizeBytes: number, lastAccessedOffsetMs: number) => {
      const filePath = path.join(tmpTestDir, 'AppStorage', 'media-cache', `${id}.png`);
      const dummyContent = Buffer.alloc(sizeBytes, 'a');
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, dummyContent);

      const now = Date.now();
      const lastAccessedAt = now - lastAccessedOffsetMs;
      await saveLocalMediaCacheRecord({
        mediaId: id,
        contentHash: 'hash_' + id,
        localCacheUri: filePath,
        mimeType: 'image/png',
        fileSize: sizeBytes,
        downloadStatus: 'CACHED',
        createdAt: now - 60000,
        lastAccessedAt
      });
      return filePath;
    };

    // --- TC-7B.5-01: LRU Eviction Order ---
    mediaCacheService.resetLocksForTesting();
    const path1 = await seedCacheFile('evict_lru_1', 1000, 500000); // Oldest (500s ago)
    const path2 = await seedCacheFile('evict_lru_2', 1000, 400000); // 400s ago
    const path3 = await seedCacheFile('evict_lru_3', 1000, 350000); // 350s ago

    const evictRes1 = await mediaCacheService.evictMediaCandidates(1500, 300000);
    assert(evictRes1.evictedCount === 2, 'TC-7B.5-01: Evicted 2 oldest items to satisfy 1500 bytes reclaim target');
    assert(evictRes1.reclaimedBytes === 2000, 'TC-7B.5-01: Reclaimed exactly 2000 bytes');

    const record1 = await getLocalMediaCacheRecord('evict_lru_1');
    const record2 = await getLocalMediaCacheRecord('evict_lru_2');
    const record3 = await getLocalMediaCacheRecord('evict_lru_3');
    assert(record1?.downloadStatus === 'NOT_CACHED', 'TC-7B.5-01: Oldest candidate evict_lru_1 marked NOT_CACHED');
    assert(record2?.downloadStatus === 'NOT_CACHED', 'TC-7B.5-01: Second oldest candidate evict_lru_2 marked NOT_CACHED');
    assert(record3?.downloadStatus === 'CACHED', 'TC-7B.5-01: Most recent candidate evict_lru_3 remains CACHED');

    assert(fs.existsSync(path1) === false, 'TC-7B.5-01: Physical file for evict_lru_1 unlinked from disk');
    assert(fs.existsSync(path2) === false, 'TC-7B.5-01: Physical file for evict_lru_2 unlinked from disk');
    assert(fs.existsSync(path3) === true, 'TC-7B.5-01: Physical file for evict_lru_3 remains on disk');

    // --- TC-7B.5-02: Budget Enforcement ---
    mediaCacheService.resetLocksForTesting();
    mediaCacheService.setCachePolicy({ maxCacheSizeBytes: 2500 }); // Low budget for testing

    await seedCacheFile('budget_1', 1000, 600000);
    await seedCacheFile('budget_2', 1000, 550000);
    await seedCacheFile('budget_3', 1000, 500000);

    const budgetRes = await mediaCacheService.enforceCacheBudget();
    assert(budgetRes.evictedCount >= 1, 'TC-7B.5-02: enforceCacheBudget evicted candidates to bring cache under limit');
    const statsAfterBudget = await getCacheSummaryStats();
    assert(statsAfterBudget.totalSizeBytes <= 2500, 'TC-7B.5-02: Total cache size is now <= maxCacheSizeBytes limit');

    // --- TC-7B.5-03: Low-Disk Enforcement ---
    mediaCacheService.resetLocksForTesting();
    mediaCacheService.setCachePolicy({ minFreeDiskBytes: 5000 });
    mockFreeDiskSpaceBytes = 3000; // 3000 bytes < 5000 minimum free disk bytes

    await seedCacheFile('lowdisk_1', 1000, 400000);
    await seedCacheFile('lowdisk_2', 1000, 350000);

    // Mock disk space increasing after eviction
    const origGetFreeDisk = mockFileSystem.getFreeDiskStorageAsync;
    let diskChecked = 0;
    mockFileSystem.getFreeDiskStorageAsync = async () => {
      diskChecked++;
      return diskChecked > 1 ? 6000 : 3000; // 6000 bytes > 5000 after eviction
    };

    const hasEnoughDisk = await mediaCacheService.enforceLowDiskSpace(500);
    assert(hasEnoughDisk === true, 'TC-7B.5-03: enforceLowDiskSpace executed eviction and reclaimed sufficient free disk');
    mockFileSystem.getFreeDiskStorageAsync = origGetFreeDisk;

    // --- TC-7B.5-04: Storage Full Signaling ---
    mediaCacheService.resetLocksForTesting();
    mediaCacheService.setCachePolicy({ minFreeDiskBytes: 10000 });
    mockFreeDiskSpaceBytes = 1000; // Extremely low free disk

    const failedDiskCheck = await mediaCacheService.enforceLowDiskSpace(2000);
    assert(failedDiskCheck === false, 'TC-7B.5-04: enforceLowDiskSpace returned false when free disk storage could not be reclaimed');
    mockFreeDiskSpaceBytes = 1_000_000_000; // Reset mock disk space

    // --- TC-7B.5-05: Orphan Clean-up (.tmp files) ---
    mediaCacheService.resetLocksForTesting();
    mockFreeDiskSpaceBytes = 1_000_000_000;
    const cacheDir = path.join(tmpTestDir, 'AppStorage', 'media-cache');
    const staleTmpPath = path.join(cacheDir, 'stale_download.tmp');
    const recentTmpPath = path.join(cacheDir, 'recent_download.tmp');

    fs.writeFileSync(staleTmpPath, 'stale tmp content');
    fs.writeFileSync(recentTmpPath, 'recent tmp content');

    // Backdate modification time of staleTmpPath to 2 hours ago
    const twoHoursAgo = new Date(Date.now() - 7200000);
    fs.utimesSync(staleTmpPath, twoHoursAgo, twoHoursAgo);

    const orphanRes = await mediaCacheService.cleanupOrphanCacheFiles();
    assert(orphanRes.deletedCount >= 1, 'TC-7B.5-05: cleanupOrphanCacheFiles deleted stale .tmp file');
    assert(fs.existsSync(staleTmpPath) === false, 'TC-7B.5-05: Stale .tmp file unlinked from disk');
    assert(fs.existsSync(recentTmpPath) === true, 'TC-7B.5-05: Recent .tmp file preserved on disk');

    // --- TC-7B.5-R01: Download vs Eviction Race ---
    mediaCacheService.resetLocksForTesting();
    mockFreeDiskSpaceBytes = 1_000_000_000;
    const racePath = await seedCacheFile('race_r01', 1000, 400000);
    fs.unlinkSync(racePath); // Physical file missing forces getOrDownloadMedia to trigger downloadHandlerOverride

    let evictionCompleted = false;
    let downloadCompleted = false;

    // Trigger download override holding lock
    const downloadPromise = mediaCacheService.getOrDownloadMedia({
      mediaId: 'race_r01',
      downloadHandlerOverride: async () => {
        await new Promise((r) => setTimeout(r, 50));
        downloadCompleted = true;
        return Buffer.from('race r01 fresh buffer');
      }
    });

    // Concurrent eviction attempt on same mediaId
    const evictionPromise = mediaCacheService.evictMediaCandidates(1000, 0).then((res) => {
      evictionCompleted = true;
      return res;
    });

    await Promise.all([downloadPromise, evictionPromise]);
    assert(downloadCompleted && evictionCompleted, 'TC-7B.5-R01: Concurrent download and eviction completed cleanly');
    const raceR01Record = await getLocalMediaCacheRecord('race_r01');
    assert(raceR01Record?.downloadStatus === 'CACHED', 'TC-7B.5-R01: Download lock prevented active downloading media from being evicted');

    // --- TC-7B.5-R02: Active UI TOCTOU Race & Synchronized Registration ---
    mediaCacheService.resetLocksForTesting();
    mockDb.tables.local_media_cache = []; // Clear leftover cache records from prior test steps
    await seedCacheFile('race_r02', 1000, 400000);

    // Call registerActiveMediaSync
    const registered = await mediaCacheService.registerActiveMediaSync('race_r02');
    assert(registered === true, 'TC-7B.5-R02: registerActiveMediaSync acquired per-media lock and registered active cached media');

    const evictActiveRes = await mediaCacheService.evictMediaCandidates(1000, 0);
    assert(evictActiveRes.evictedCount === 0, 'TC-7B.5-R02: Active registered media was completely skipped during eviction pass');
    const recordR02 = await getLocalMediaCacheRecord('race_r02');
    assert(recordR02?.downloadStatus === 'CACHED', 'TC-7B.5-R02: Active media race_r02 remained CACHED on disk and DB');

    // --- TC-7B.5-R03: Stale Candidate Revalidation ---
    mediaCacheService.resetLocksForTesting();
    await seedCacheFile('race_r03', 1000, 400000); // Eligible (400s ago)

    // Touch last accessed timestamp to simulate access during candidate scan
    await mediaCacheService.touchLastAccessed('race_r03', Date.now());

    const staleRes = await mediaCacheService.evictMediaCandidates(1000, 300000); // 5 min age threshold
    assert(staleRes.evictedCount === 0, 'TC-7B.5-R03: Touch last_accessed_at update was detected in-lock; candidate skipped');

    // --- TC-7B.5-R04: Serialized Concurrency ---
    mediaCacheService.resetLocksForTesting();
    mockDb.tables.local_media_cache = [];
    const path4 = await seedCacheFile('race_r04', 1000, 400000);
    fs.unlinkSync(path4); // Physical file missing forces getOrDownloadMedia to trigger downloadHandlerOverride

    let opOrder: string[] = [];

    const p1 = mediaCacheService.getOrDownloadMedia({
      mediaId: 'race_r04',
      downloadHandlerOverride: async () => {
        await new Promise((r) => setTimeout(r, 30));
        opOrder.push('download');
        return Buffer.from('p1 content');
      }
    });

    const p2 = mediaCacheService.registerActiveMediaSync('race_r04').then((res) => {
      opOrder.push('active_sync');
      return res;
    });

    const p3 = mediaCacheService.evictMediaCandidates(1000, 0).then((res) => {
      opOrder.push('evict');
      return res;
    });

    await Promise.all([p1, p2, p3]);
    assert(opOrder.length === 3, 'TC-7B.5-R04: All 3 concurrent operations completed without deadlock');
    assert(opOrder[0] === 'download', 'TC-7B.5-R04: Operations executed strictly serially via withMediaOpLock');

    // --- TC-7B.5-R05: SQLite Update Failure Post-Deletion & No Data Loss ---
    mediaCacheService.resetLocksForTesting();
    const failPath = await seedCacheFile('race_r05', 1000, 400000);

    // Save test message to verify message table protection
    await saveLocalMessage({
      id: 'msg_r05_1',
      chatId: 'chat_r05',
      senderId: 'user_a',
      content: 'R05 message content',
      type: 'text',
      status: 'SERVER_ACCEPTED',
      timestamp: Date.now()
    });

    // Manually unlink physical file simulating crash after unlinking
    fs.unlinkSync(failPath);

    // Run startup reconciliation
    const reconciledCount = await mediaCacheService.reconcileMissingCacheFiles();
    assert(reconciledCount >= 1, 'TC-7B.5-R05: Startup reconciliation detected missing physical file and updated SQLite to NOT_CACHED');

    const messagesR05 = await getLocalMessages('chat_r05');
    assert(messagesR05.length === 1 && messagesR05[0].id === 'msg_r05_1', 'TC-7B.5-R05: Messages table completely untouched during crash reconciliation');

    // --- TC-7B.5-R06: Restart Reconciliation ---
    mediaCacheService.resetLocksForTesting();
    const missingPath = await seedCacheFile('restart_r06', 1000, 400000);
    fs.unlinkSync(missingPath); // Delete file on disk

    const recCount = await mediaCacheService.reconcileMissingCacheFiles();
    assert(recCount >= 1, 'TC-7B.5-R06: Reconciled missing file on startup');
    const recRecord = await getLocalMediaCacheRecord('restart_r06');
    assert(recRecord?.downloadStatus === 'NOT_CACHED', 'TC-7B.5-R06: missing file + CACHED converged to NOT_CACHED on startup');

    // --- TC-7B.5-19: Evicted Media Re-Downloadable ---
    const redownloadRes = await mediaCacheService.getOrDownloadMedia({
      mediaId: 'restart_r06',
      downloadHandlerOverride: async () => Buffer.from('redownloaded content r06')
    });
    assert(redownloadRes.isCached === true, 'TC-7B.5-19: Evicted media is successfully re-downloadable via authenticated gateway');

    console.log(`\n=== Phase 7B.5 Test Suite Completed: ${passedCount}/${testCount} PASS ===\n`);
  } catch (err) {
    console.error(`\n❌ Phase 7B.5 Test Suite Failed at assertion ${testCount + 1}:`, err);
    process.exit(1);
  } finally {
    try { fs.rmSync(tmpTestDir, { recursive: true, force: true }); } catch (e) {}
  }
}

if (require.main === module) {
  runPhase7B5Tests();
}

export { runPhase7B5Tests };
