/**
 * Phase 7B.4 — Mobile Media Cache Policy & Database Helpers Verification Suite
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Module from 'module';

// --- Mock Expo & React Native modules before loading app modules ---
const tmpTestDir = path.join('/tmp', 'test_app_storage_p7b4_' + Date.now());
if (!fs.existsSync(tmpTestDir)) {
  fs.mkdirSync(tmpTestDir, { recursive: true });
}

const mockFileSystem = {
  documentDirectory: tmpTestDir.endsWith('/') ? tmpTestDir : tmpTestDir + '/',
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
  getInfoAsync: async (fileUri: string) => {
    try {
      const targetPath = fileUri.replace('file://', '');
      const stat = fs.statSync(targetPath);
      return { exists: true, isDirectory: stat.isDirectory(), size: stat.size };
    } catch (e) {
      return { exists: false, isDirectory: false };
    }
  },
  makeDirectoryAsync: async (dirUri: string, options?: any) => {
    const targetPath = dirUri.replace('file://', '');
    fs.mkdirSync(targetPath, { recursive: true });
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
  saveLocalMessage,
  getLocalMessages,
} = require('../src/core/storage/database');
import type { LocalMediaCacheRecord } from '../src/core/storage/database';
const {
  mediaCacheService,
  DEFAULT_MEDIA_CACHE_POLICY,
} = require('../src/services/mediaCacheService');
import type { MediaCachePolicyConfig } from '../src/services/mediaCacheService';

// --- In-Memory SQLite Mock Engine for Unit Verification ---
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
    } else if (sql.includes('download_status IN (\'NOT_CACHED\'')) {
      const [thresholdTime] = params;
      const filtered = this.tables.local_media_cache
        .filter((m) => ['NOT_CACHED', 'TRANSIENT_FAILURE', 'PERMANENT_FAILURE', 'STORAGE_FULL'].includes(m.download_status) && m.last_accessed_at <= thresholdTime)
        .sort((a, b) => a.last_accessed_at - b.last_accessed_at);
      return filtered.map((r) => ({
        mediaId: r.media_id,
        contentHash: r.content_hash,
        localCacheUri: r.local_cache_uri,
        mimeType: r.mime_type,
        fileSize: r.file_size,
        downloadStatus: r.downloadStatus,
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
    } else if (sql.includes('GROUP BY download_status')) {
      const counts: Record<string, number> = {};
      for (const item of this.tables.local_media_cache) {
        counts[item.download_status] = (counts[item.download_status] || 0) + 1;
      }
      return Object.keys(counts).map((status) => ({ status, count: counts[status] }));
    }
    return [];
  }
}

async function runPhase7B4Tests() {
  console.log('=== Starting Phase 7B.4 Mobile Media Cache Policy & Database Helpers Test Suite ===\n');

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
    // --- TC-7B.4-01: Default Policy Configuration ---
    const policy = mediaCacheService.getCachePolicy();
    assert(policy.maxCacheSizeBytes === 524_288_000, 'TC-7B.4-01: Default maxCacheSizeBytes is 500 MB (524,288,000 bytes)');
    assert(policy.minFreeDiskBytes === 209_715_200, 'TC-7B.4-01: Default minFreeDiskBytes is 200 MB (209,715,200 bytes)');
    assert(policy.maxSingleFileSizeBytes === 104_857_600, 'TC-7B.4-01: Default maxSingleFileSizeBytes is 100 MB (104,857,600 bytes)');
    assert(policy.minEvictionAgeMs === 300_000, 'TC-7B.4-01: Default minEvictionAgeMs is 5 minutes (300,000 ms)');
    assert(policy.orphanCleanupAgeMs === 3_600_000, 'TC-7B.4-01: Default orphanCleanupAgeMs is 1 hour (3,600,000 ms)');
    assert(policy.lastAccessedThrottleMs === 60_000, 'TC-7B.4-01: Default lastAccessedThrottleMs is 1 minute (60,000 ms)');

    // --- TC-7B.4-02: Custom Policy Override & Validation ---
    mediaCacheService.setCachePolicy({ maxCacheSizeBytes: 100_000_000, maxSingleFileSizeBytes: 50_000_000 });
    const updatedPolicy = mediaCacheService.getCachePolicy();
    assert(updatedPolicy.maxCacheSizeBytes === 100_000_000, 'TC-7B.4-02: setCachePolicy updates maxCacheSizeBytes');
    assert(updatedPolicy.maxSingleFileSizeBytes === 50_000_000, 'TC-7B.4-02: setCachePolicy updates maxSingleFileSizeBytes');

    let invalidThrown: boolean = false;
    try {
      mediaCacheService.setCachePolicy({ maxCacheSizeBytes: -100 });
    } catch (e: any) {
      invalidThrown = e.message.includes('greater than 0');
    }
    assert(invalidThrown, 'TC-7B.4-02: setCachePolicy rejects non-positive maxCacheSizeBytes');

    mediaCacheService.resetCachePolicy();
    assert(mediaCacheService.getCachePolicy().maxCacheSizeBytes === 524_288_000, 'TC-7B.4-02: resetCachePolicy restores defaults');

    // --- TC-7B.4-03: Deterministic LRU Candidate Ordering ---
    const now = Date.now();
    await saveLocalMediaCacheRecord({ mediaId: 'media_lru_1', localCacheUri: '/path/1', fileSize: 1000, downloadStatus: 'CACHED', createdAt: now - 10000, lastAccessedAt: now - 10000 });
    await saveLocalMediaCacheRecord({ mediaId: 'media_lru_2', localCacheUri: '/path/2', fileSize: 2000, downloadStatus: 'CACHED', createdAt: now - 9000, lastAccessedAt: now - 5000 });
    await saveLocalMediaCacheRecord({ mediaId: 'media_lru_3', localCacheUri: '/path/3', fileSize: 3000, downloadStatus: 'CACHED', createdAt: now - 8000, lastAccessedAt: now - 20000 });

    const candidates = await getDbEvictionCandidates(50, 0);
    assert(candidates.length === 3, 'TC-7B.4-03: Fetched all 3 CACHED records as eviction candidates');
    assert(candidates[0].mediaId === 'media_lru_3', 'TC-7B.4-03: Oldest accessed item (media_lru_3) is candidate #1');
    assert(candidates[1].mediaId === 'media_lru_1', 'TC-7B.4-03: Second oldest item (media_lru_1) is candidate #2');
    assert(candidates[2].mediaId === 'media_lru_2', 'TC-7B.4-03: Most recent item (media_lru_2) is candidate #3');

    // --- TC-7B.4-04: Cache Metadata State Update (Not File Deletion) ---
    const mockFilePath = path.join(tmpTestDir, 'test_p7b4_dummy.png');
    fs.writeFileSync(mockFilePath, 'dummy file content');
    await saveLocalMediaCacheRecord({ mediaId: 'media_meta_1', localCacheUri: mockFilePath, fileSize: 500, downloadStatus: 'CACHED', createdAt: now, lastAccessedAt: now });

    await markMediaAsNotCached('media_meta_1', 'Evicted by policy');
    const updatedRecord = await getLocalMediaCacheRecord('media_meta_1');
    assert(updatedRecord?.downloadStatus === 'NOT_CACHED', 'TC-7B.4-04: markMediaAsNotCached sets downloadStatus to NOT_CACHED');
    assert(updatedRecord?.localCacheUri === null, 'TC-7B.4-04: markMediaAsNotCached sets localCacheUri to null');
    assert(fs.existsSync(mockFilePath), 'TC-7B.4-04: Physical disk file was NOT deleted by markMediaAsNotCached (Separation of Concerns)');
    try { fs.unlinkSync(mockFilePath); } catch (e) {}

    // --- TC-7B.4-05: Timestamp Throttling Primitive ---
    mediaCacheService.clearTimestampThrottleCache();
    const t0 = 1000000;
    const updated1 = await mediaCacheService.touchLastAccessed('media_lru_1', t0);
    assert(updated1, 'TC-7B.4-05: First touchLastAccessed updates timestamp');

    const updated2 = await mediaCacheService.touchLastAccessed('media_lru_1', t0 + 30000);
    assert(!updated2, 'TC-7B.4-05: Second touchLastAccessed within throttle interval (30s) is throttled (returns false)');

    const updated3 = await mediaCacheService.touchLastAccessed('media_lru_1', t0 + 65000);
    assert(updated3, 'TC-7B.4-05: Third touchLastAccessed after throttle interval (65s) executes update');

    // --- TC-7B.4-06: Active Media Protection at Service Layer ---
    mediaCacheService.registerActiveMedia('media_lru_3');
    assert(mediaCacheService.isMediaActive('media_lru_3'), 'TC-7B.4-06: registerActiveMedia registers mediaId');

    const protectedCandidates = await mediaCacheService.getEvictionCandidates(50, 0);
    assert(protectedCandidates.find((c) => c.mediaId === 'media_lru_3') === undefined, 'TC-7B.4-06: Protected media_lru_3 is filtered out of service eviction candidates');
    assert(protectedCandidates.some((c) => c.mediaId === 'media_lru_1'), 'TC-7B.4-06: Unprotected media_lru_1 remains in service eviction candidates');

    mediaCacheService.unregisterActiveMedia('media_lru_3');
    assert(!mediaCacheService.isMediaActive('media_lru_3'), 'TC-7B.4-06: unregisterActiveMedia removes protection');

    // --- TC-7B.4-07: Missing Physical File Fall-through ---
    await saveLocalMediaCacheRecord({ mediaId: 'media_missing_file', localCacheUri: path.join(tmpTestDir, 'non_existent_file_12345.png'), fileSize: 100, downloadStatus: 'CACHED', createdAt: now, lastAccessedAt: now });

    let downloadTriggered: boolean = false;
    const downloadRes = await mediaCacheService.getOrDownloadMedia({
      mediaId: 'media_missing_file',
      downloadHandlerOverride: async (id) => {
        downloadTriggered = true;
        return Buffer.from('Re-downloaded buffer content');
      }
    });
    assert(downloadTriggered, 'TC-7B.4-07: Missing local disk file triggers fall-through re-download');
    assert(downloadRes.isCached, 'TC-7B.4-07: Re-downloaded file is successfully cached');

    // --- TC-7B.4-08: Cache Summary Statistics ---
    const stats = await getCacheSummaryStats();
    assert(stats.cachedCount >= 3, 'TC-7B.4-08: getCacheSummaryStats returns accurate cachedCount');
    assert(stats.totalSizeBytes > 0, 'TC-7B.4-08: getCacheSummaryStats returns accurate totalSizeBytes');
    assert(stats.oldestAccessedAt !== null, 'TC-7B.4-08: getCacheSummaryStats returns oldestAccessedAt');
    assert(stats.newestAccessedAt !== null, 'TC-7B.4-08: getCacheSummaryStats returns newestAccessedAt');
    assert(stats.statusBreakdown['CACHED'] !== undefined, 'TC-7B.4-08: statusBreakdown includes CACHED status count');

    // --- TC-7B.4-09: Storage Full Policy Signaling ---
    let storageFullErrThrown: boolean = false;
    try {
      await mediaCacheService.getOrDownloadMedia({
        mediaId: 'media_enospc_test',
        downloadHandlerOverride: async () => {
          throw new Error('ENOSPC: no space left on device, write error');
        }
      });
    } catch (e) {
      storageFullErrThrown = true;
    }
    assert(storageFullErrThrown, 'TC-7B.4-09: ENOSPC download error throws exception');
    const enospcRecord = await getLocalMediaCacheRecord('media_enospc_test');
    assert(enospcRecord?.downloadStatus === 'STORAGE_FULL', 'TC-7B.4-09: ENOSPC error marks record status as STORAGE_FULL in SQLite');

    // --- TC-7B.4-10: Temporary (.tmp) File Exclusion ---
    const orphans = await getOrphanCacheRecords(0);
    assert(orphans.every((r) => !r.localCacheUri?.endsWith('.tmp')), 'TC-7B.4-10: getOrphanCacheRecords does not return .tmp paths as cached entries');

    // --- TC-7B.4-11: Parallel Download Lock Deduplication ---
    mediaCacheService.resetLocksForTesting();
    let downloadCount = 0;
    const slowHandler = async (id: string) => {
      downloadCount++;
      await new Promise((r) => setTimeout(r, 50));
      return Buffer.from('Parallel test data');
    };

    const [p1, p2, p3] = await Promise.all([
      mediaCacheService.getOrDownloadMedia({ mediaId: 'parallel_media_1', downloadHandlerOverride: slowHandler }),
      mediaCacheService.getOrDownloadMedia({ mediaId: 'parallel_media_1', downloadHandlerOverride: slowHandler }),
      mediaCacheService.getOrDownloadMedia({ mediaId: 'parallel_media_1', downloadHandlerOverride: slowHandler })
    ]);
    assert(downloadCount === 1, 'TC-7B.4-11: 3 parallel calls for same mediaId executed download handler exactly ONCE (Lock Deduplication)');
    assert(p1.localCacheUri === p2.localCacheUri && p2.localCacheUri === p3.localCacheUri, 'TC-7B.4-11: All parallel callers received identical cached URI');

    // --- TC-7B.4-12: Message/Outbox/Conversation Invariant Preservation ---
    await saveLocalMessage({
      id: 'msg_inv_1',
      chatId: 'chat_inv_1',
      senderId: 'user_a',
      content: 'Invariant check message',
      type: 'text',
      status: 'SERVER_ACCEPTED',
      timestamp: Date.now()
    });

    await markMediaAsNotCached('media_lru_1');
    await saveLocalMediaCacheRecord({ mediaId: 'media_inv_2', localCacheUri: '/p/2', downloadStatus: 'NOT_CACHED', createdAt: Date.now(), lastAccessedAt: Date.now() });

    const messages = await getLocalMessages('chat_inv_1');
    assert(messages.length === 1 && messages[0].id === 'msg_inv_1', 'TC-7B.4-12: Message table records are untouched by media cache operations');

    // --- TC-7B.4-13: SHA-256 Checksum Failure Behavior ---
    let shaErrorThrown: boolean = false;
    const testContent = Buffer.from('SHA256 Test Content');
    const wrongHash = '0000000000000000000000000000000000000000000000000000000000000000';

    try {
      await mediaCacheService.getOrDownloadMedia({
        mediaId: 'media_sha_fail',
        expectedContentHash: wrongHash,
        downloadHandlerOverride: async () => testContent
      });
    } catch (e: any) {
      shaErrorThrown = e.message.includes('checksum mismatch');
    }
    assert(shaErrorThrown, 'TC-7B.4-13: Checksum mismatch throws error');
    const shaRecord = await getLocalMediaCacheRecord('media_sha_fail');
    assert(shaRecord?.downloadStatus === 'PERMANENT_FAILURE', 'TC-7B.4-13: Checksum mismatch records PERMANENT_FAILURE status in SQLite');

    // --- TC-7B.4-14: Re-download after NOT_CACHED ---
    await markMediaAsNotCached('media_sha_fail');
    const redownloadContent = Buffer.from('Re-download valid content');
    const validHash = crypto.createHash('sha256').update(redownloadContent).digest('hex');

    const redownloadRes = await mediaCacheService.getOrDownloadMedia({
      mediaId: 'media_sha_fail',
      expectedContentHash: validHash,
      downloadHandlerOverride: async () => redownloadContent
    });
    assert(redownloadRes.isCached, 'TC-7B.4-14: Re-download after NOT_CACHED succeeds');
    const restoredRecord = await getLocalMediaCacheRecord('media_sha_fail');
    assert(restoredRecord?.downloadStatus === 'CACHED', 'TC-7B.4-14: Re-download restores CACHED status in SQLite');

    // --- TC-7B.4-15: Maximum Single File Size Rejection ---
    mediaCacheService.resetCachePolicy();
    let maxFileErrThrown: boolean = false;
    try {
      await mediaCacheService.getOrDownloadMedia({
        mediaId: 'media_oversized_1',
        fileSize: 150_000_000,
        downloadHandlerOverride: async () => Buffer.from('should not be called')
      });
    } catch (e: any) {
      maxFileErrThrown = e.message.includes('MAX_SINGLE_FILE_SIZE_EXCEEDED');
    }
    assert(maxFileErrThrown, 'TC-7B.4-15: Pre-download size > 100MB throws MAX_SINGLE_FILE_SIZE_EXCEEDED error');

    const oversizedRecord = await getLocalMediaCacheRecord('media_oversized_1');
    assert(oversizedRecord?.downloadStatus === 'PERMANENT_FAILURE', 'TC-7B.4-15: Oversized media rejection records PERMANENT_FAILURE status in SQLite');

    console.log(`\n=== Phase 7B.4 Test Suite Completed: ${passedCount}/${testCount} PASS ===\n`);
  } catch (err) {
    console.error(`\n❌ Phase 7B.4 Test Suite Failed at assertion ${testCount + 1}:`, err);
    process.exit(1);
  } finally {
    try { fs.rmSync(tmpTestDir, { recursive: true, force: true }); } catch (e) {}
  }
}

if (require.main === module) {
  runPhase7B4Tests();
}

export { runPhase7B4Tests };
