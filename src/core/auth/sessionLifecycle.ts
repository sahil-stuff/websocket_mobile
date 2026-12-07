/**
 * ASTRA P1-DATA: Session Lifecycle, Generation Guard, & Worker Registry
 *
 * Provides:
 * 1. Pure-TS SHA-256 hashing & strict accountId validation (zero Hermes polyfill dependency).
 * 2. Monotonically increasing sessionGeneration to prevent A -> B -> A ABA races.
 * 3. WorkerRegistry to track in-flight async background jobs and await bounded settlement on logout.
 * 4. Coordinated activateAccountSession() with generation-conditional rollback.
 */

// --- Pure-TS SHA-256 (FIPS 180-4) ---
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const utf8 = unescape(encodeURIComponent(str));
  const bytes = new Uint8Array(utf8.length);
  for (let i = 0; i < utf8.length; i++) {
    bytes[i] = utf8.charCodeAt(i);
  }
  return bytes;
}

function rotr(value: number, shift: number): number {
  return (value >>> shift) | (value << (32 - shift));
}

export function sha256BytesHex(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function sha256Hex(input: string): string {
  return sha256BytesHex(utf8ToBytes(input));
}

export class InvalidAccountIdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAccountIdError';
  }
}

/**
 * Validates raw accountId without mutating or trimming it.
 * Rejects empty strings, leading/trailing whitespace, path separators, and control chars.
 */
export function validateAccountId(accountId: unknown): string {
  if (typeof accountId !== 'string') {
    throw new InvalidAccountIdError('Account ID must be a non-empty string');
  }
  if (accountId.length === 0 || accountId.length > 128) {
    throw new InvalidAccountIdError('Account ID length must be between 1 and 128 characters');
  }
  if (accountId !== accountId.trim()) {
    throw new InvalidAccountIdError('Account ID must not contain leading or trailing whitespace');
  }
  if (!/^[a-zA-Z0-9._:-]+$/.test(accountId)) {
    throw new InvalidAccountIdError('Account ID contains disallowed characters');
  }
  return accountId;
}

export function getAccountStorageHash(accountId: string): string {
  const validId = validateAccountId(accountId);
  return sha256Hex(validId).slice(0, 32);
}

// --- Session Generation & Active Account Context ---
let sessionGeneration = 0;
let activeSessionAccountId: string | null = null;

export interface SessionContextSnapshot {
  accountId: string | null;
  generation: number;
}

export function getSessionContext(): SessionContextSnapshot {
  return {
    accountId: activeSessionAccountId,
    generation: sessionGeneration,
  };
}

export function getSessionGeneration(): number {
  return sessionGeneration;
}

export function beginAccountSession(accountId: string): number {
  const validId = validateAccountId(accountId);
  sessionGeneration += 1;
  activeSessionAccountId = validId;
  return sessionGeneration;
}

export function invalidateAccountSession(): number {
  sessionGeneration += 1;
  activeSessionAccountId = null;
  return sessionGeneration;
}

export function invalidateAccountSessionIfCurrent(expectedGeneration: number): boolean {
  if (sessionGeneration !== expectedGeneration) {
    return false;
  }
  sessionGeneration += 1;
  activeSessionAccountId = null;
  return true;
}

export function isSessionCurrent(expectedAccountId: string, expectedGeneration: number): boolean {
  return (
    activeSessionAccountId !== null &&
    activeSessionAccountId === expectedAccountId &&
    sessionGeneration === expectedGeneration
  );
}

// --- WorkerRegistry ---
interface TrackedWorker {
  id: number;
  name: string;
  sessionGen: number;
  promise: Promise<void>;
}

let nextWorkerId = 1;
const activeWorkers = new Set<TrackedWorker>();

export interface WorkerDrainResult {
  settled: boolean;
  pendingWorkers: string[];
}

/**
 * Registers an async background job under a specific sessionGeneration.
 * If the session has already advanced, the job is not started.
 */
export function registerWorker<T>(
  name: string,
  expectedSessionGen: number,
  fn: () => Promise<T>
): Promise<T | undefined> {
  if (expectedSessionGen !== sessionGeneration) {
    return Promise.resolve(undefined);
  }

  const workerId = nextWorkerId++;
  let resolveTracked!: () => void;
  const trackedPromise = new Promise<void>((resolve) => {
    resolveTracked = resolve;
  });

  const entry: TrackedWorker = {
    id: workerId,
    name,
    sessionGen: expectedSessionGen,
    promise: trackedPromise,
  };
  activeWorkers.add(entry);

  const runPromise = (async () => {
    try {
      return await fn();
    } finally {
      activeWorkers.delete(entry);
      resolveTracked();
    }
  })();

  // Prevent unhandled rejection warnings on detached background workers while still propagating to direct awaiters
  runPromise.catch(() => {});

  return runPromise;
}

/**
 * Synchronously invalidates the current session and awaits bounded settlement of active workers.
 * Never treats a timeout as successful termination: returns { settled: false, pendingWorkers }.
 */
export async function invalidateAndAwaitWorkers(timeoutMs: number = 3000): Promise<WorkerDrainResult> {
  invalidateAccountSession();

  if (activeWorkers.size === 0) {
    return { settled: true, pendingWorkers: [] };
  }

  const snapshot = Array.from(activeWorkers);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  const allSettled = Promise.allSettled(snapshot.map((w) => w.promise)).then(() => 'SETTLED' as const);
  const timeoutPromise = new Promise<'TIMEOUT'>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve('TIMEOUT');
    }, timeoutMs);
  });

  const outcome = await Promise.race([allSettled, timeoutPromise]);
  if (timer) clearTimeout(timer);

  if (outcome === 'TIMEOUT' || timedOut) {
    const pending = snapshot
      .filter((w) => activeWorkers.has(w))
      .map((w) => `${w.name}#${w.id}(gen=${w.sessionGen})`);
    if (pending.length > 0) {
      return { settled: false, pendingWorkers: pending };
    }
  }

  return { settled: true, pendingWorkers: [] };
}

export function getActiveWorkerCountForTesting(): number {
  return activeWorkers.size;
}

export function resetSessionLifecycleForTesting(): void {
  sessionGeneration = 0;
  activeSessionAccountId = null;
  activeWorkers.clear();
}

// --- Coordinated Account Session Activation ---
export interface ActivateSessionDeps {
  initDatabase: (accountId: string) => Promise<void>;
  closeDatabaseIfGeneration: (expectedLifecycleGen: number, drainTimeoutMs?: number, expectedAccountId?: string) => Promise<void>;
  getLifecycleGeneration: () => number;
  ensureAccountMediaCacheDir: (accountId: string) => Promise<string>;
  setCredentialsAction: (payload: { user: any; token: string }) => any;
}

let defaultDepsLoader: (() => Promise<ActivateSessionDeps>) | null = null;

export function registerActivateSessionDepsLoader(loader: () => Promise<ActivateSessionDeps>): void {
  defaultDepsLoader = loader;
}

async function resolveActivateDeps(override?: Partial<ActivateSessionDeps>): Promise<ActivateSessionDeps> {
  if (
    override?.initDatabase &&
    override?.closeDatabaseIfGeneration &&
    override?.getLifecycleGeneration &&
    override?.ensureAccountMediaCacheDir &&
    override?.setCredentialsAction
  ) {
    return override as ActivateSessionDeps;
  }

  if (defaultDepsLoader) {
    const loaded = await defaultDepsLoader();
    return { ...loaded, ...override } as ActivateSessionDeps;
  }

  const [dbMod, fileMod, authMod] = await Promise.all([
    import('../storage/database'),
    import('../storage/fileManager'),
    import('../../features/auth/authSlice'),
  ]);

  return {
    initDatabase: dbMod.initDatabase,
    closeDatabaseIfGeneration: dbMod.closeDatabaseIfGeneration,
    getLifecycleGeneration: dbMod.getLifecycleGeneration,
    ensureAccountMediaCacheDir: fileMod.ensureAccountMediaCacheDir,
    setCredentialsAction: authMod.setCredentials,
    ...override,
  };
}

/**
 * Activates an authenticated account session:
 * 1. Validates accountId and advances sessionGeneration.
 * 2. Initializes account-scoped SQLite DB and media-cache directory.
 * 3. Rolls back ONLY its own session/lifecycle generation on failure.
 * 4. Dispatches setCredentials only after storage activation succeeds.
 */
export async function activateAccountSession(
  user: any,
  token: string,
  dispatch: (action: any) => any,
  depsOverride?: Partial<ActivateSessionDeps>
): Promise<{ accountId: string; sessionGeneration: number }> {
  const rawId = user?._id ?? user?.id;
  const accountId = validateAccountId(rawId);
  const deps = await resolveActivateDeps(depsOverride);

  const mySessionGen = beginAccountSession(accountId);
  const lifecycleGenBefore = deps.getLifecycleGeneration();

  try {
    await deps.initDatabase(accountId);
    if (!isSessionCurrent(accountId, mySessionGen)) {
      throw new Error('Session superseded during database activation');
    }

    await deps.ensureAccountMediaCacheDir(accountId);
    if (!isSessionCurrent(accountId, mySessionGen)) {
      throw new Error('Session superseded during media cache activation');
    }

    dispatch(deps.setCredentialsAction({ user, token }));
    return { accountId, sessionGeneration: mySessionGen };
  } catch (err) {
    const wasCurrent = invalidateAccountSessionIfCurrent(mySessionGen);
    if (wasCurrent) {
      await deps.closeDatabaseIfGeneration(lifecycleGenBefore + 1, 5000, accountId).catch(() => {});
    }
    throw err;
  }
}

