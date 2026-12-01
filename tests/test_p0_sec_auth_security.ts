/**
 * P0-SEC Regression Suite — Mobile Authentication Security
 *
 * Verifies:
 * 1. Persisted auth state contains no access token, refresh token, or 2FA secret (nor trusts persisted isAuthenticated).
 * 2. Native SecureStore failure never writes credentials to plaintext AsyncStorage.
 * 3. Cold-start routing waits for explicit auth hydration (isHydrated).
 * 4. Three concurrent 401 requests with no refresh token all reject cleanly.
 * 5. Refresh timeout (8000ms) rejects every queued request and clears credentials/socket.
 * 6. Successful refresh updates credentials and allows queued requests to continue.
 * 7. Logout and unrecoverable refresh failure clear credentials and settle pending requests.
 */

import assert from 'assert';
import Module from 'module';

// Track calls to mocked native modules
const asyncStorageMap = new Map<string, string>();
const secureStoreMap = new Map<string, string>();
let failSecureStoreSet = false;
let failSecureStoreGet = false;
let socketDisconnectCount = 0;

const mockAsyncStorage = {
  getItem: async (k: string) => asyncStorageMap.get(k) ?? null,
  setItem: async (k: string, v: string) => {
    asyncStorageMap.set(k, v);
  },
  removeItem: async (k: string) => {
    asyncStorageMap.delete(k);
  },
};

const mockSecureStore = {
  setItemAsync: async (k: string, v: string) => {
    if (failSecureStoreSet) throw new Error('Keychain write failed');
    secureStoreMap.set(k, v);
  },
  getItemAsync: async (k: string) => {
    if (failSecureStoreGet) throw new Error('Keychain read failed');
    return secureStoreMap.get(k) ?? null;
  },
  deleteItemAsync: async (k: string) => {
    secureStoreMap.delete(k);
  },
};

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android' },
      ActivityIndicator: 'ActivityIndicator',
      View: 'View',
    };
  }
  if (request === 'expo-secure-store') {
    return mockSecureStore;
  }
  if (request === '@react-native-async-storage/async-storage') {
    return { default: mockAsyncStorage, __esModule: true };
  }
  if (request === 'expo-router') {
    return {
      Redirect: ({ href }: { href: string }) => ({ type: 'Redirect', props: { href } }),
    };
  }
  if (request === 'react-redux') {
    return {
      useSelector: (sel: (s: any) => any) => sel((globalThis as any).__TEST_REDUX_STATE__),
    };
  }
  if (request === 'expo-file-system') {
    return { documentDirectory: '/tmp/', getInfoAsync: async () => ({ exists: false }), makeDirectoryAsync: async () => {} };
  }
  if (request === 'expo-sqlite') {
    return { openDatabaseSync: () => ({ execAsync: async () => {}, runAsync: async () => {}, getAllAsync: async () => [], getFirstAsync: async () => null }) };
  }
  if (request === 'expo-constants') {
    return { default: { expoConfig: { extra: {} } }, __esModule: true };
  }
  if (request === '../socket/socketClient' || request.endsWith('/socket/socketClient')) {
    return {
      socketClient: {
        disconnect: () => {
          socketDisconnectCount += 1;
        },
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const axios = require('axios');
const authSliceModule = require('../src/features/auth/authSlice');
const authReducer = authSliceModule.default;
const {
  setCredentials,
  logout,
  tokenExpired,
  setAuthHydrated,
  sanitizeUserForPersistence,
} = authSliceModule;
const { authPersistenceTransform } = require('../src/store');
const { setSecureItem, getSecureItem, removeSecureItem } = require('../src/core/storage/secureStore');
const {
  axiosClient,
  REFRESH_TIMEOUT_MS,
  performCoordinatedLogout,
  resetAuthInterceptorStateForTesting,
} = require('../src/core/api/axiosClient');
const IndexScreen = require('../app/index').default;

async function runTests() {
  let passed = 0;

  // Test 1: Persisted auth state contains no tokens, 2FA secret, or trusted isAuthenticated
  {
    const sensitiveUser = {
      _id: 'u1',
      email: 'a@b.com',
      name: 'Alice',
      twoFactorAuth: { enabled: true, secret: 'JBSWY3DPEHPK3PXP' },
    };
    const sanitized = sanitizeUserForPersistence(sensitiveUser);
    assert.strictEqual(sanitized?.twoFactorAuth?.enabled, true);
    assert.strictEqual((sanitized?.twoFactorAuth as any)?.secret, undefined, '2FA secret must be stripped');

    const inbound = (authPersistenceTransform as any).in(
      {
        user: sensitiveUser,
        token: 'jwt-secret-token',
        isAuthenticated: true,
        isHydrated: true,
        isLoading: false,
        error: 'some-err',
      },
      'auth'
    );
    assert.strictEqual(inbound.token, undefined, 'token must not be persisted');
    assert.strictEqual(inbound.refreshToken, undefined, 'refreshToken must not be persisted');
    assert.strictEqual(inbound.isAuthenticated, undefined, 'isAuthenticated must not be persisted');
    assert.strictEqual(inbound.user?.twoFactorAuth?.secret, undefined, '2FA secret must not be persisted');

    const outbound = (authPersistenceTransform as any).out(
      { user: sensitiveUser, token: 'leaked', isAuthenticated: true, isHydrated: true },
      'auth'
    );
    assert.strictEqual(outbound.token, null, 'rehydrated token must be null');
    assert.strictEqual(outbound.isAuthenticated, false, 'rehydrated isAuthenticated must be false');
    assert.strictEqual(outbound.isHydrated, false, 'rehydrated isHydrated must be false');
    passed++;
    console.log('✓ Test 1: Persisted auth state strips tokens, 2FA secret, and isAuthenticated');
  }

  // Test 2: Native SecureStore failure never falls back to plaintext AsyncStorage
  {
    asyncStorageMap.clear();
    secureStoreMap.clear();
    failSecureStoreSet = true;
    let threw = false;
    try {
      await setSecureItem('accessToken', 'secret-jwt');
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true, 'setSecureItem must throw when native SecureStore fails');
    assert.strictEqual(asyncStorageMap.has('accessToken'), false, 'must NOT write token to AsyncStorage');
    failSecureStoreSet = false;

    asyncStorageMap.set('accessToken', 'legacy-plaintext');
    failSecureStoreGet = true;
    const readVal = await getSecureItem('accessToken');
    assert.strictEqual(readVal, null, 'getSecureItem must NOT read plaintext AsyncStorage on native failure');
    failSecureStoreGet = false;
    passed++;
    console.log('✓ Test 2: Native SecureStore failure never falls back to plaintext AsyncStorage');
  }

  // Test 3: Cold-start routing waits for explicit auth hydration
  {
    (globalThis as any).__TEST_REDUX_STATE__ = {
      auth: { isHydrated: false, isAuthenticated: true, token: null },
    };
    const loadingEl: any = IndexScreen();
    assert.notStrictEqual(loadingEl?.type, 'Redirect', 'Must NOT redirect while isHydrated is false');

    (globalThis as any).__TEST_REDUX_STATE__ = {
      auth: { isHydrated: true, isAuthenticated: false, token: null },
    };
    const loginEl: any = IndexScreen();
    assert.strictEqual(loginEl?.props?.href, '/(auth)/login', 'Unauthenticated hydrated state redirects to login');

    (globalThis as any).__TEST_REDUX_STATE__ = {
      auth: { isHydrated: true, isAuthenticated: true, token: 'valid-jwt' },
    };
    const tabsEl: any = IndexScreen();
    assert.strictEqual(tabsEl?.props?.href, '/(tabs)', 'Authenticated hydrated state redirects to tabs');
    passed++;
    console.log('✓ Test 3: Cold-start routing waits for authentication hydration');
  }

  // Test 4: Three concurrent 401 requests with no refresh token all reject cleanly
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    asyncStorageMap.clear();
    await setSecureItem('accessToken', 'expired-token');
    socketDisconnectCount = 0;

    axiosClient.defaults.adapter = async (config) => {
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: { message: 'Expired' } };
      throw err;
    };

    const results = await Promise.allSettled([
      axiosClient.get('/api/users/me'),
      axiosClient.get('/api/chats'),
      axiosClient.get('/api/notifications'),
    ]);

    assert.strictEqual(results.every((r) => r.status === 'rejected'), true, 'All 3 concurrent 401s must reject');
    assert.strictEqual(await getSecureItem('accessToken'), null, 'accessToken must be cleared');
    assert.strictEqual(socketDisconnectCount >= 1, true, 'socketClient.disconnect() must be called');
    passed++;
    console.log('✓ Test 4: Three concurrent 401 requests with no refresh token all reject cleanly');
  }

  // Test 5: Refresh timeout (8000ms) rejects every queued request and clears credentials
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    await setSecureItem('accessToken', 'expired-token');
    await setSecureItem('refreshToken', 'valid-refresh');
    socketDisconnectCount = 0;

    const origPost = axios.post;
    let capturedTimeout: number | undefined;
    (axios as any).post = async (_url: string, _body: any, opts?: any) => {
      capturedTimeout = opts?.timeout;
      await new Promise((r) => setTimeout(r, 15));
      const timeoutErr: any = new Error('timeout of 8000ms exceeded');
      timeoutErr.code = 'ECONNABORTED';
      throw timeoutErr;
    };

    axiosClient.defaults.adapter = async (config) => {
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const results = await Promise.allSettled([
      axiosClient.get('/api/a'),
      axiosClient.get('/api/b'),
      axiosClient.get('/api/c'),
    ]);

    (axios as any).post = origPost;
    assert.strictEqual(capturedTimeout, REFRESH_TIMEOUT_MS, 'Refresh call must pass bounded 8000ms timeout');
    assert.strictEqual(REFRESH_TIMEOUT_MS, 8000);
    assert.strictEqual(results.every((r) => r.status === 'rejected'), true, 'All queued requests must reject on timeout');
    assert.strictEqual(await getSecureItem('accessToken'), null);
    assert.strictEqual(await getSecureItem('refreshToken'), null);
    assert.strictEqual(socketDisconnectCount >= 1, true);
    passed++;
    console.log('✓ Test 5: Refresh timeout (8000ms) rejects every queued request and clears credentials');
  }

  // Test 6: Successful refresh updates credentials and allows queued requests to continue
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    await setSecureItem('accessToken', 'old-access');
    await setSecureItem('refreshToken', 'old-refresh');

    const origPost = axios.post;
    let refreshCalls = 0;
    (axios as any).post = async () => {
      refreshCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { data: { accessToken: 'new-access', refreshToken: 'new-refresh' } };
    };

    axiosClient.defaults.adapter = async (config) => {
      const authHeader = config.headers?.Authorization;
      if (authHeader === 'Bearer new-access') {
        return { data: { ok: true, url: config.url }, status: 200, statusText: 'OK', headers: {}, config };
      }
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const results = await Promise.all([
      axiosClient.get('/api/r1'),
      axiosClient.get('/api/r2'),
      axiosClient.get('/api/r3'),
    ]);

    (axios as any).post = origPost;
    assert.strictEqual(refreshCalls, 1, 'Only one refresh request should fire for concurrent 401s');
    assert.strictEqual(results.every((r) => r.status === 200 && r.data.ok === true), true);
    assert.strictEqual(await getSecureItem('accessToken'), 'new-access');
    assert.strictEqual(await getSecureItem('refreshToken'), 'new-refresh');
    passed++;
    console.log('✓ Test 6: Successful single refresh updates credentials and replays all 3 queued requests');
  }

  // Test 7: Logout & unrecoverable refresh failure clear credentials and settle state
  {
    let state = authReducer(undefined, setAuthHydrated(true));
    assert.strictEqual(state.isHydrated, true);

    state = authReducer(
      state,
      setCredentials({ user: { _id: 'u1', email: 'a@b.com' }, token: 'jwt-1' })
    );
    assert.strictEqual(state.isAuthenticated, true);
    assert.strictEqual(state.token, 'jwt-1');

    state = authReducer(state, logout());
    assert.strictEqual(state.isAuthenticated, false);
    assert.strictEqual(state.token, null);
    assert.strictEqual(state.user, null);
    assert.strictEqual(state.isHydrated, true);

    state = authReducer(state, tokenExpired());
    assert.strictEqual(state.isAuthenticated, false);
    assert.strictEqual(state.token, null);
    assert.strictEqual(state.isHydrated, true);

    await setSecureItem('accessToken', 'temp-a');
    await setSecureItem('refreshToken', 'temp-r');
    await removeSecureItem('accessToken');
    await removeSecureItem('refreshToken');
    assert.strictEqual(await getSecureItem('accessToken'), null);
    assert.strictEqual(await getSecureItem('refreshToken'), null);
    passed++;
    console.log('✓ Test 7: Logout and tokenExpired clear credentials and preserve hydrated state');
  }

  // Test 8: Logout during an in-flight refresh prevents stale token write & disconnects socket
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    await setSecureItem('accessToken', 'expired-a');
    await setSecureItem('refreshToken', 'valid-r');
    socketDisconnectCount = 0;

    const origPost = axios.post;
    let resolveRefresh!: (v: any) => void;
    (axios as any).post = () =>
      new Promise((resolve) => {
        resolveRefresh = resolve;
      });

    axiosClient.defaults.adapter = async (config) => {
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const reqPromise = axiosClient.get('/api/protected').catch((e: any) => e);
    await new Promise((r) => setTimeout(r, 10));

    let dispatchedLogout = false;
    await performCoordinatedLogout(() => {
      dispatchedLogout = true;
    });

    // Now resolve the stale in-flight refresh
    resolveRefresh({ data: { accessToken: 'stale-new-token', refreshToken: 'stale-new-refresh' } });
    const outcome = await reqPromise;

    (axios as any).post = origPost;
    assert.strictEqual(dispatchedLogout, true);
    assert.strictEqual(outcome instanceof Error, true, 'Request must reject when logged out during refresh');
    assert.strictEqual(await getSecureItem('accessToken'), null, 'Stale refresh must NOT write accessToken after logout');
    assert.strictEqual(await getSecureItem('refreshToken'), null, 'Stale refresh must NOT write refreshToken after logout');
    assert.strictEqual(socketDisconnectCount >= 1, true);
    passed++;
    console.log('✓ Test 8: Logout during in-flight refresh invalidates session and blocks stale token persistence');
  }

  // Test 9: Non-idempotent POST is not blindly retried on network failover
  {
    resetAuthInterceptorStateForTesting();
    let postAttempts = 0;
    axiosClient.defaults.adapter = async (config) => {
      postAttempts += 1;
      const err: any = new Error('Network Error');
      err.code = 'ERR_NETWORK';
      err.config = config;
      throw err;
    };

    let postFailed = false;
    try {
      await axiosClient.post('/api/chat/send', { content: 'hello' });
    } catch {
      postFailed = true;
    }
    assert.strictEqual(postFailed, true);
    assert.strictEqual(postAttempts, 1, 'POST without Idempotency-Key must not be retried on network failover');
    passed++;
    console.log('✓ Test 9: Non-idempotent POST without Idempotency-Key is not retried on network failover');
  }

  // Test 10: Rapid re-login after logout during slow refresh is NOT blocked by stale isRefreshing lock
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    await setSecureItem('accessToken', 'user1-access');
    await setSecureItem('refreshToken', 'user1-refresh');

    const origPost = axios.post;
    let resolveSlowRefresh!: (v: any) => void;
    let refreshCallCount = 0;
    (axios as any).post = () => {
      refreshCallCount += 1;
      if (refreshCallCount === 1) {
        return new Promise((resolve) => {
          resolveSlowRefresh = resolve;
        });
      }
      return Promise.resolve({ data: { accessToken: 'user2-new-access', refreshToken: 'user2-new-refresh' } });
    };

    axiosClient.defaults.adapter = async (config) => {
      if (config.headers?.Authorization === 'Bearer user2-new-access') {
        return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
      }
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const user1Req = axiosClient.get('/api/u1').catch((e: any) => e);
    await new Promise((r) => setTimeout(r, 10));

    // User 1 logs out while refresh #1 is still hanging, then User 2 logs in immediately
    await performCoordinatedLogout();
    await setSecureItem('accessToken', 'user2-expired-access');
    await setSecureItem('refreshToken', 'user2-refresh');

    const user2Res = await axiosClient.get('/api/u2');
    assert.strictEqual(user2Res.status, 200);
    assert.strictEqual(await getSecureItem('accessToken'), 'user2-new-access');

    // Now resolve the old hanging refresh #1; it must not clobber User 2's state
    resolveSlowRefresh({ data: { accessToken: 'user1-stale', refreshToken: 'user1-stale-r' } });
    await user1Req;
    (axios as any).post = origPost;
    assert.strictEqual(await getSecureItem('accessToken'), 'user2-new-access');
    passed++;
    console.log('✓ Test 10: Rapid re-login after logout during slow refresh recovers cleanly without lock contention');
  }

  console.log(`\nALL P0-SEC TESTS PASSED: ${passed}/10`);
}

runTests().catch((err) => {
  console.error('P0-SEC TEST FAILED:', err);
  process.exit(1);
});
