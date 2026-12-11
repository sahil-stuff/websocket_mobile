import * as FileSystem from 'expo-file-system';
import { getAccountStorageHash } from '../auth/sessionLifecycle';

let Platform: { OS: string } = { OS: 'ios' };
try {
  Platform = require('react-native').Platform;
} catch {}

const BASE_DIR = `${FileSystem.documentDirectory}AppStorage/`;
const MEDIA_DIR = `${BASE_DIR}media/`;
const MEDIA_CACHE_DIR = `${BASE_DIR}media-cache/`;
const POSTS_CACHE_DIR = `${BASE_DIR}posts/`;

export { BASE_DIR, MEDIA_DIR, MEDIA_CACHE_DIR, POSTS_CACHE_DIR };

export function getAccountMediaCacheDir(accountId: string): string {
  const hash = getAccountStorageHash(accountId);
  return `${MEDIA_CACHE_DIR}${hash}/`;
}

export async function ensureAccountMediaCacheDir(accountId: string): Promise<string> {
  const dir = getAccountMediaCacheDir(accountId);
  if (Platform.OS === 'web') {
    return dir;
  }
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

export async function deleteAccountMediaCacheDir(accountId: string): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  const dir = getAccountMediaCacheDir(accountId);
  await FileSystem.deleteAsync(dir, { idempotent: true });
}

/**
 * Initializes the local file system directory hierarchy.
 */
export async function initFileSystem(): Promise<void> {
  try {
    const baseInfo = await FileSystem.getInfoAsync(BASE_DIR);
    if (!baseInfo.exists) {
      await FileSystem.makeDirectoryAsync(BASE_DIR, { intermediates: true });
    }

    const mediaInfo = await FileSystem.getInfoAsync(MEDIA_DIR);
    if (!mediaInfo.exists) {
      await FileSystem.makeDirectoryAsync(MEDIA_DIR, { intermediates: true });
    }

    const mediaCacheInfo = await FileSystem.getInfoAsync(MEDIA_CACHE_DIR);
    if (!mediaCacheInfo.exists) {
      await FileSystem.makeDirectoryAsync(MEDIA_CACHE_DIR, { intermediates: true });
    }

    const postsInfo = await FileSystem.getInfoAsync(POSTS_CACHE_DIR);
    if (!postsInfo.exists) {
      await FileSystem.makeDirectoryAsync(POSTS_CACHE_DIR, { intermediates: true });
    }
    console.log('[FileSystem] Storage directory hierarchy (including media-cache) verified successfully.');
  } catch (err) {
    console.error('[FileSystem] Error initializing storage directories:', err);
  }
}

/**
 * Atomically saves a text/JSON file by writing to a temporary file first,
 * then performing an atomic move.
 */
export async function saveAtomicJson(filename: string, data: any): Promise<boolean> {
  try {
    await initFileSystem();
    const tempUri = `${BASE_DIR}${filename}.tmp`;
    const finalUri = `${BASE_DIR}${filename}`;

    const jsonString = JSON.stringify(data);
    await FileSystem.writeAsStringAsync(tempUri, jsonString, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    try {
      // On Android, moveAsync fails if target file already exists
      const existing = await FileSystem.getInfoAsync(finalUri);
      if (existing.exists) {
        await FileSystem.deleteAsync(finalUri, { idempotent: true });
      }

      await FileSystem.moveAsync({
        from: tempUri,
        to: finalUri,
      });
    } catch (_) {
      // Fallback: direct write if moveAsync encounters a filesystem lock/concurrency collision
      await FileSystem.writeAsStringAsync(finalUri, jsonString, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
    }

    return true;
  } catch (err) {
    console.error(`[FileSystem] Failed atomic write for ${filename}:`, err);
    return false;
  }
}

/**
 * Reads a JSON file from local FileSystem storage.
 */
export async function readJson<T>(filename: string): Promise<T | null> {
  try {
    const finalUri = `${BASE_DIR}${filename}`;
    const info = await FileSystem.getInfoAsync(finalUri);
    if (!info.exists) return null;

    const content = await FileSystem.readAsStringAsync(finalUri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return JSON.parse(content) as T;
  } catch (err) {
    console.error(`[FileSystem] Failed to read ${filename}:`, err);
    return null;
  }
}
