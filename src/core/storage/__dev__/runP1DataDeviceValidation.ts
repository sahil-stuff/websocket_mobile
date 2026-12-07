/**
 * __DEV__-only Native Android 10-Cycle Validation Runner for ASTRA P1-DATA.
 * Exercises real expo-sqlite (~14.0.6) openDatabaseAsync, WAL, db_metadata,
 * concurrent ops, PRAGMA wal_checkpoint(TRUNCATE), closeAsync, and expo-file-system
 * media-cache isolation across 10 consecutive A <-> B account switches.
 */
import * as FileSystem from 'expo-file-system';
import { activateAccountSession } from '../../auth/sessionLifecycle';
import { performCoordinatedLogout } from '../../api/axiosClient';
import {
  getAccountDbName,
  getDatabaseStateSnapshot,
  getLocalMessages,
  saveLocalMessage,
} from '../database';
import { getAccountMediaCacheDir } from '../fileManager';

export interface DeviceValidationResult {
  passed: boolean;
  cyclesCompleted: number;
  totalCycles: number;
  dbNameA: string;
  dbNameB: string;
  mediaDirA: string;
  mediaDirB: string;
  sqliteFilesPresent: string[];
  legacyDbCreated: boolean;
  errors: string[];
  timestamp: string;
}

let activeValidationPromise: Promise<DeviceValidationResult> | null = null;

export async function runP1DataDeviceValidation(totalCycles = 10): Promise<DeviceValidationResult> {
  if (activeValidationPromise) {
    return activeValidationPromise;
  }
  activeValidationPromise = executeP1DataDeviceValidation(totalCycles).finally(() => {
    activeValidationPromise = null;
  });
  return activeValidationPromise;
}

async function executeP1DataDeviceValidation(totalCycles = 10): Promise<DeviceValidationResult> {
  if (!__DEV__) {
    throw new Error('runP1DataDeviceValidation is restricted to __DEV__ builds');
  }

  const userA = { _id: 'emu_user_A', name: 'Emulator A' };
  const userB = { _id: 'emu_user_B', name: 'Emulator B' };
  const dbNameA = getAccountDbName(userA._id);
  const dbNameB = getAccountDbName(userB._id);
  const mediaDirA = getAccountMediaCacheDir(userA._id);
  const mediaDirB = getAccountMediaCacheDir(userB._id);
  const errors: string[] = [];
  let cyclesCompleted = 0;

  const noopDispatch = () => {};

  for (let cycle = 1; cycle <= totalCycles; cycle++) {
    try {
      // --- Account A ---
      await activateAccountSession(userA, `tok_A_${cycle}`, noopDispatch);
      await Promise.all([
        saveLocalMessage({
          id: `msg_A_${cycle}`,
          chatId: 'emu_chat_shared_id',
          senderId: userA._id,
          content: `secret_A_${cycle}`,
          type: 'text',
          status: 'queued',
          timestamp: Date.now(),
        }),
        getLocalMessages('emu_chat_shared_id', 50, 0),
      ]);
      const aMsgs = await getLocalMessages('emu_chat_shared_id', 100, 0);
      if (aMsgs.some((m) => m.senderId === userB._id || m.content.includes('secret_B_'))) {
        throw new Error(`Cycle ${cycle}: Cross-account leak detected in Account A DB`);
      }
      if (!aMsgs.some((m) => m.id === `msg_A_${cycle}`)) {
        throw new Error(`Cycle ${cycle}: Account A message missing after write`);
      }
      await FileSystem.writeAsStringAsync(`${mediaDirA}file_A_${cycle}.txt`, `A_${cycle}`);
      await performCoordinatedLogout(noopDispatch);

      const snapAfterA = getDatabaseStateSnapshot();
      if (snapAfterA.state !== 'UNINITIALIZED' || snapAfterA.activeAccountId !== null) {
        throw new Error(`Cycle ${cycle}: DB did not close cleanly after A logout (state=${snapAfterA.state})`);
      }

      // --- Account B ---
      await activateAccountSession(userB, `tok_B_${cycle}`, noopDispatch);
      await Promise.all([
        saveLocalMessage({
          id: `msg_B_${cycle}`,
          chatId: 'emu_chat_shared_id',
          senderId: userB._id,
          content: `secret_B_${cycle}`,
          type: 'text',
          status: 'queued',
          timestamp: Date.now(),
        }),
        getLocalMessages('emu_chat_shared_id', 50, 0),
      ]);
      const bMsgs = await getLocalMessages('emu_chat_shared_id', 100, 0);
      if (bMsgs.some((m) => m.senderId === userA._id || m.content.includes('secret_A_'))) {
        throw new Error(`Cycle ${cycle}: Cross-account leak detected in Account B DB`);
      }
      if (!bMsgs.some((m) => m.id === `msg_B_${cycle}`)) {
        throw new Error(`Cycle ${cycle}: Account B message missing after write`);
      }
      await FileSystem.writeAsStringAsync(`${mediaDirB}file_B_${cycle}.txt`, `B_${cycle}`);
      await performCoordinatedLogout(noopDispatch);

      const snapAfterB = getDatabaseStateSnapshot();
      if (snapAfterB.state !== 'UNINITIALIZED' || snapAfterB.activeAccountId !== null) {
        throw new Error(`Cycle ${cycle}: DB did not close cleanly after B logout (state=${snapAfterB.state})`);
      }

      cyclesCompleted = cycle;
      console.log(`[P1-DATA-DEVICE-VALIDATION] Cycle ${cycle}/${totalCycles} PASS`);
    } catch (err: any) {
      const msg = err?.message || String(err);
      errors.push(`Cycle ${cycle}: ${msg}`);
      console.error(`[P1-DATA-DEVICE-VALIDATION] Cycle ${cycle} FAIL:`, msg);
      await performCoordinatedLogout(noopDispatch).catch(() => {});
      break;
    }
  }

  let sqliteFilesPresent: string[] = [];
  let legacyDbCreated = false;
  try {
    const sqliteDir = `${FileSystem.documentDirectory}SQLite/`;
    const info = await FileSystem.getInfoAsync(sqliteDir);
    if (info.exists) {
      sqliteFilesPresent = await FileSystem.readDirectoryAsync(sqliteDir);
      legacyDbCreated = sqliteFilesPresent.includes('app_local_v1.db');
    }
  } catch (err: any) {
    errors.push(`SQLite dir inspection failed: ${err?.message || String(err)}`);
  }

  const passed = errors.length === 0 && cyclesCompleted === totalCycles && !legacyDbCreated;
  const result: DeviceValidationResult = {
    passed,
    cyclesCompleted,
    totalCycles,
    dbNameA,
    dbNameB,
    mediaDirA,
    mediaDirB,
    sqliteFilesPresent,
    legacyDbCreated,
    errors,
    timestamp: new Date().toISOString(),
  };

  try {
    await FileSystem.writeAsStringAsync(
      `${FileSystem.documentDirectory}p1_data_device_validation.json`,
      JSON.stringify(result, null, 2)
    );
  } catch {}

  console.log(`[P1-DATA-DEVICE-VALIDATION] RESULT: ${passed ? 'PASS' : 'FAIL'} (${cyclesCompleted}/${totalCycles})`);
  return result;
}

