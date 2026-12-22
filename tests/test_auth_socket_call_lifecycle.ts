/**
 * Regression Suite: Auth Refresh Coalescing, Session Generation Abort, & Call Socket Lifecycle
 *
 * Verifies:
 * 1. Concurrent Axios 401 + Socket `auth:token-expired` coalesce into a single `axios.post` refresh call.
 * 2. Logout (`performCoordinatedLogout`) mid-refresh aborts via `getSessionGeneration()`, prevents stale token persistence, and skips `auth:refresh` emit.
 * 3. `useCallManager` binds listeners when `socketClient` connects after mount (`null -> socket1`) and re-binds cleanly when `socketClient` swaps to a new `io()` instance (`socket1 -> socket2`).
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const assert = require('assert');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

// --- Mocked Storage & Event Emitter Helpers ---
const secureStoreMap = new Map<string, string>();
const asyncStorageMap = new Map<string, string>();

const mockSecureStore = {
  getItemAsync: async (k: string) => secureStoreMap.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    secureStoreMap.set(k, v);
  },
  deleteItemAsync: async (k: string) => {
    secureStoreMap.delete(k);
  },
};

const mockAsyncStorage = {
  getItem: async (k: string) => asyncStorageMap.get(k) ?? null,
  setItem: async (k: string, v: string) => {
    asyncStorageMap.set(k, v);
  },
  removeItem: async (k: string) => {
    asyncStorageMap.delete(k);
  },
};

class MockSocket {
  public id: string;
  public connected = true;
  public handlers = new Map<string, Set<(...args: any[]) => void>>();
  public emitted: Array<{ event: string; data: any }> = [];

  constructor(id: string) {
    this.id = id;
  }

  on(event: string, fn: (...args: any[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn?: (...args: any[]) => void) {
    if (!this.handlers.has(event)) return this;
    if (fn) {
      this.handlers.get(event)!.delete(fn);
    } else {
      this.handlers.delete(event);
    }
    return this;
  }

  emit(event: string, data?: any) {
    this.emitted.push({ event, data });
    return true;
  }

  trigger(event: string, data?: any) {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn(data);
    }
  }

  disconnect() {
    this.connected = false;
  }
}

// --- Minimal React Hooks Harness for useCallManager ---
const hookSlots: any[] = [];
let hookIndex = 0;
let pendingEffects: Array<{ idx: number; create: () => void | (() => void); deps?: any[] }> = [];
const activeCleanups = new Map<number, () => void>();

const mockReact = {
  useState: <T>(initial: T | (() => T)) => {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }
    const setState = (updater: T | ((prev: T) => T)) => {
      hookSlots[idx] = typeof updater === 'function' ? (updater as (prev: T) => T)(hookSlots[idx]) : updater;
    };
    return [hookSlots[idx], setState];
  },
  useRef: <T>(initial: T) => {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = { current: initial };
    }
    return hookSlots[idx];
  },
  useCallback: <T extends (...args: any[]) => any>(fn: T) => fn,
  useEffect: (create: () => void | (() => void), deps?: any[]) => {
    const idx = hookIndex++;
    pendingEffects.push({ idx, create, deps });
  },
};

function renderHook<T>(fn: () => T): T {
  hookIndex = 0;
  pendingEffects = [];
  const result = fn();
  for (const eff of pendingEffects) {
    const prev = hookSlots[eff.idx];
    const changed = !prev || !eff.deps || eff.deps.some((d, i) => !Object.is(d, prev[i]));
    if (changed) {
      const oldCleanup = activeCleanups.get(eff.idx);
      if (oldCleanup) oldCleanup();
      const cleanup = eff.create();
      if (typeof cleanup === 'function') activeCleanups.set(eff.idx, cleanup);
      hookSlots[eff.idx] = eff.deps;
    }
  }
  return result;
}

function unmountHooks() {
  for (const cleanup of activeCleanups.values()) cleanup();
  activeCleanups.clear();
  hookSlots.length = 0;
}

// --- Controllable SocketClient Mock ---
let currentMockSocket: MockSocket | null = null;
const socketChangeListeners = new Set<(s: any) => void>();
const mockSocketClient = {
  getSocket: () => currentMockSocket,
  isConnected: () => Boolean(currentMockSocket?.connected),
  disconnect: () => {
    if (currentMockSocket) {
      currentMockSocket.disconnect();
      currentMockSocket = null;
      socketChangeListeners.forEach((l) => l(null));
    }
  },
  onSocketChange: (listener: (s: any) => void) => {
    socketChangeListeners.add(listener);
    return () => socketChangeListeners.delete(listener);
  },
  setMockSocket: (next: MockSocket | null) => {
    currentMockSocket = next;
    socketChangeListeners.forEach((l) => l(next));
  },
};

const dispatchedActions: any[] = [];
const mockStore: any = {
  dispatch: (action: any) => dispatchedActions.push(action),
  getState: () => ({ auth: { user: { _id: 'caller-1', name: 'Caller' } } }),
};

// --- Intercept Module._load ---
const originalLoad = (Module as any)._load;
// Save originalLoad for Test G which needs to load real modules
const savedOriginalLoad = originalLoad;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'expo-secure-store') return mockSecureStore;
  if (request === '@react-native-async-storage/async-storage') return mockAsyncStorage;
  if (request === 'react') return mockReact;
  if (request === 'react-redux') {
    return { useSelector: (sel: any) => sel(mockStore.getState()), useDispatch: () => mockStore.dispatch };
  }
  if (request === 'expo-av') return { Audio: { setAudioModeAsync: async () => {} } };
  if (request === 'react-native') return { Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove: () => {} }) } };
  if (request === 'react-native-webrtc') {
    return {
      RTCPeerConnection: class {
        onicecandidate: any = null;
        ontrack: any = null;
        onaddstream: any = null;
        oniceconnectionstatechange: any = null;
        getSenders() { return []; }
        addTrack() {}
        createOffer = async () => ({ type: 'offer', sdp: 'mock-sdp' });
        setLocalDescription = async () => {};
        close() {}
      },
      RTCSessionDescription: class { init: any; constructor(init: any) { this.init = init; } },
      RTCIceCandidate: class { init: any; constructor(init: any) { this.init = init; } },
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => [] }) },
    };
  }
  if (request.endsWith('/socketClient') || request.endsWith('\\socketClient') || request === './socketClient') {
    return { socketClient: mockSocketClient };
  }
  if (request.endsWith('/storage/database') || request.endsWith('\\storage\\database')) {
    return {
      saveLocalMessage: async () => {},
      deleteLocalChatAtomic: async () => {},
      updateOutboxItemStatus: async () => {},
      closeDatabase: async () => {},
    };
  }
  if (request.endsWith('/services/chatSyncService') || request.endsWith('/services/outboxService') || request.endsWith('/services/chatMigrationCoordinator') || request.endsWith('/services/mediaCacheService')) {
    return {
      syncDeletedChats: async () => {},
      reconcileActiveChats: async () => {},
      outboxService: { setStore: () => {}, processOutbox: async () => {}, resetForAccountSwitch: () => {} },
      chatMigrationCoordinator: { resetForAccountSwitch: () => {} },
      mediaCacheService: { resetForAccountSwitch: () => {} },
    };
  }
  if (request.endsWith('/auth/sessionLifecycle') && parent?.filename?.includes('axiosClient')) {
    if (request === 'expo-notifications') {
    return {
      scheduleNotificationAsync: async () => 'notif-id',
      AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
  }
  if (request === '../../store' || request.endsWith('/store')) {
    return { store: mockStore };
  }
  if (request === 'expo-notifications') {
    return {
      scheduleNotificationAsync: async () => 'notif-id',
      AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function runTests() {
  const axios = require('axios');
  const {
    axiosClient,
    performCoordinatedLogout,
    resetAuthInterceptorStateForTesting,
  } = require('../src/core/api/axiosClient');
  const { registerSocketEventBus } = require('../src/core/socket/socketEventBus');
  const { useCallManager } = require('../src/hooks/useCallManager');

  let passed = 0;

  // Test A: Concurrent 401 + auth:token-expired coalesce into ONE refresh call
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    dispatchedActions.length = 0;
    await mockSecureStore.setItemAsync('accessToken', 'expired-a');
    await mockSecureStore.setItemAsync('refreshToken', 'valid-r');

    const sock = new MockSocket('sock-auth-1');
    mockSocketClient.setMockSocket(sock);
    registerSocketEventBus(mockStore);

    let refreshPosts = 0;
    let resolveRefresh!: (v: any) => void;
    const origPost = axios.post;
    (axios as any).post = () => {
      refreshPosts += 1;
      return new Promise((resolve) => {
        resolveRefresh = resolve;
      });
    };

    let apiAttempt = 0;
    axiosClient.defaults.adapter = async (config: any) => {
      apiAttempt += 1;
      if (config.headers?.Authorization === 'Bearer fresh-a') {
        return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
      }
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const reqPromise = axiosClient.get('/api/protected');
    await new Promise((r) => setTimeout(r, 10));
    // Fire socket auth:token-expired while 401 refresh is already in flight
    sock.trigger('auth:token-expired');
    await new Promise((r) => setTimeout(r, 10));

    assert.strictEqual(refreshPosts, 1, 'Concurrent 401 + auth:token-expired must coalesce into a single refresh call');

    resolveRefresh({ data: { accessToken: 'fresh-a', refreshToken: 'fresh-r' } });
    const res = await reqPromise;
    await new Promise((r) => setTimeout(r, 10));
    (axios as any).post = origPost;

    assert.strictEqual(res.status, 200);
    assert.strictEqual(apiAttempt, 2);
    assert.strictEqual(await mockSecureStore.getItemAsync('accessToken'), 'fresh-a');
    assert.strictEqual(await mockSecureStore.getItemAsync('refreshToken'), 'fresh-r');
    const authRefreshEmits = sock.emitted.filter((e) => e.event === 'auth:refresh');
    assert.strictEqual(authRefreshEmits.length, 1);
    assert.strictEqual(authRefreshEmits[0].data.accessToken, 'fresh-a');
    passed++;
    console.log('✓ Test A: Concurrent 401 + auth:token-expired coalesce into single refresh call');
  }

  // Test B: Logout mid-refresh aborts cleanly via getSessionGeneration()
  {
    resetAuthInterceptorStateForTesting();
    secureStoreMap.clear();
    dispatchedActions.length = 0;
    await mockSecureStore.setItemAsync('accessToken', 'expired-b');
    await mockSecureStore.setItemAsync('refreshToken', 'valid-r-b');

    const sock = new MockSocket('sock-auth-2');
    mockSocketClient.setMockSocket(sock);
    registerSocketEventBus(mockStore);

    let resolveRefresh!: (v: any) => void;
    const origPost = axios.post;
    (axios as any).post = () =>
      new Promise((resolve) => {
        resolveRefresh = resolve;
      });

    axiosClient.defaults.adapter = async (config: any) => {
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: {} };
      throw err;
    };

    const reqPromise = axiosClient.get('/api/protected-b').catch((e: any) => e);
    await new Promise((r) => setTimeout(r, 10));
    sock.trigger('auth:token-expired');
    await new Promise((r) => setTimeout(r, 10));

    let logoutDispatched = false;
    await performCoordinatedLogout(() => {
      logoutDispatched = true;
    });

    resolveRefresh({ data: { accessToken: 'stale-a', refreshToken: 'stale-r' } });
    const reqErr = await reqPromise;
    await new Promise((r) => setTimeout(r, 10));
    (axios as any).post = origPost;

    assert.strictEqual(logoutDispatched, true);
    assert.strictEqual(reqErr instanceof Error, true);
    assert.strictEqual(await mockSecureStore.getItemAsync('accessToken'), null, 'Stale accessToken must not be persisted after logout');
    assert.strictEqual(await mockSecureStore.getItemAsync('refreshToken'), null, 'Stale refreshToken must not be persisted after logout');
    assert.strictEqual(sock.emitted.filter((e) => e.event === 'auth:refresh').length, 0, 'Must not emit auth:refresh after logout');
    passed++;
    console.log('✓ Test B: Logout mid-refresh aborts cleanly via getSessionGeneration()');
  }

  // Test C: useCallManager binds when socket connects after mount and when socket swaps to new io() instance
  {
    unmountHooks();
    mockSocketClient.setMockSocket(null); // null on initial mount!

    renderHook(() => useCallManager('call-123', 'audio', false));
    assert.strictEqual(currentMockSocket, null);

    // 1. Socket connects AFTER mount
    const sock1 = new MockSocket('call-sock-1');
    mockSocketClient.setMockSocket(sock1);
    assert.strictEqual((sock1.handlers.get('call:accepted')?.size ?? 0) > 0, true, 'call:accepted must bind when socket connects after mount');

    // 2. Socket swaps to a new io() instance (failover)
    const sock2 = new MockSocket('call-sock-2');
    mockSocketClient.setMockSocket(sock2);

    assert.strictEqual(sock1.handlers.get('call:accepted')?.size ?? 0, 0, 'Old socket listeners must be unbound on socket swap');
    assert.strictEqual((sock2.handlers.get('call:accepted')?.size ?? 0) > 0, true, 'New socket must have call:accepted bound');

    // Trigger call:accepted on sock2 and verify call:offer is emitted on sock2 (not sock1)
    sock2.trigger('call:accepted', { callId: 'call-123', acceptedBy: 'callee-2' });
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(sock1.emitted.filter((e) => e.event === 'call:offer').length, 0, 'Old socket must not emit call:offer');
    assert.strictEqual(sock2.emitted.filter((e) => e.event === 'call:offer').length, 1, 'New socket must emit call:offer');

    unmountHooks();
    assert.strictEqual(sock2.handlers.get('call:accepted')?.size ?? 0, 0, 'Unmount must clean up all listeners on active socket');
    passed++;
    console.log('✓ Test C: useCallManager binds on delayed connect and re-binds cleanly on socket swap');
  }

  // Test D: ngrok-skip-browser-warning header attached for ngrok dev URLs and NOT for Render
  {
    const { isNgrokUrl } = require('../src/core/api/endpoints');
    assert.strictEqual(isNgrokUrl('https://abc123.ngrok-free.app/api'), true);
    assert.strictEqual(isNgrokUrl('https://abc123.ngrok-free.dev'), true);
    assert.strictEqual(isNgrokUrl('https://websocket-chat-app-docker.onrender.com/api'), false);

    let capturedHeaders: Record<string, any> = {};
    axiosClient.defaults.adapter = async (config: any) => {
      capturedHeaders = config.headers || {};
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    };

    await axiosClient.get('/health', { baseURL: 'https://abc123.ngrok-free.app' });
    assert.strictEqual(capturedHeaders['ngrok-skip-browser-warning'], 'true', 'Must attach ngrok-skip-browser-warning for ngrok URLs');

    await axiosClient.get('/health', { baseURL: 'https://websocket-chat-app-docker.onrender.com' });
    assert.strictEqual(capturedHeaders['ngrok-skip-browser-warning'], undefined, 'Must NOT attach ngrok header for Render URLs');

    passed++;
    console.log('✓ Test D: ngrok-skip-browser-warning header attached only for ngrok URLs');
  }

  // Test E: isNgrokUrl rejects false positives (ngrok in path/query/non-ngrok domain)
  {
    const { isNgrokUrl } = require('../src/core/api/endpoints');
    
    // False positives - should return false
    assert.strictEqual(isNgrokUrl('https://example.com/ngrok-test'), false, 'Must reject ngrok in path');
    assert.strictEqual(isNgrokUrl('https://evilngrok.com'), false, 'Must reject evilngrok.com domain');
    assert.strictEqual(isNgrokUrl('https://ngrok.example.com/api'), false, 'Must reject ngrok subdomain of non-ngrok domain');
    assert.strictEqual(isNgrokUrl('https://example.com?ngrok=true'), false, 'Must reject ngrok in query');
    assert.strictEqual(isNgrokUrl('https://example.com#ngrok'), false, 'Must reject ngrok in hash');
    assert.strictEqual(isNgrokUrl('https://myngrokapp.com'), false, 'Must reject domain containing ngrok but not ngrok TLD');
    assert.strictEqual(isNgrokUrl('http://localhost:4000'), false, 'Must reject localhost');
    assert.strictEqual(isNgrokUrl('http://10.0.2.2:4000'), false, 'Must reject emulator IP');
    assert.strictEqual(isNgrokUrl(null), false, 'Must handle null');
    assert.strictEqual(isNgrokUrl(undefined), false, 'Must handle undefined');
    assert.strictEqual(isNgrokUrl(''), false, 'Must handle empty string');
    assert.strictEqual(isNgrokUrl('not-a-url'), false, 'Must handle invalid URL');
    
    // True positives - should return true
    assert.strictEqual(isNgrokUrl('https://abc.ngrok-free.app/api'), true, 'Must accept ngrok-free.app subdomain');
    assert.strictEqual(isNgrokUrl('https://abc.ngrok-free.dev'), true, 'Must accept ngrok-free.dev subdomain');
    assert.strictEqual(isNgrokUrl('https://xyz.ngrok.io'), true, 'Must accept ngrok.io subdomain');
    assert.strictEqual(isNgrokUrl('https://xyz.ngrok.app'), true, 'Must accept ngrok.app subdomain');
    assert.strictEqual(isNgrokUrl('https://ngrok-free.app'), true, 'Must accept bare ngrok-free.app');
    assert.strictEqual(isNgrokUrl('https://ngrok-free.dev'), true, 'Must accept bare ngrok-free.dev');
    assert.strictEqual(isNgrokUrl('https://ngrok.io'), true, 'Must accept bare ngrok.io');
    assert.strictEqual(isNgrokUrl('https://ngrok.app'), true, 'Must accept bare ngrok.app');
    assert.strictEqual(isNgrokUrl('https://sub.domain.ngrok-free.app/path?query=1'), true, 'Must accept nested subdomain with path/query');
    
    passed++;
    console.log('✓ Test E: isNgrokUrl rejects false positives and accepts valid ngrok domains');
  }

  // Test F: tokenRefresh.ts (refreshAccessToken) attaches ngrok-skip-browser-warning for ngrok URLs
  {
    // Set up mock BEFORE requiring modules (CommonJS named imports are copied, not live)
    const originalLoad = (Module as any)._load;
    (Module as any)._load = function (request: string, parent: any, isMain: boolean) {
      if (request === '../api/endpoints' || request.endsWith('/api/endpoints') || request === '../../core/api/endpoints') {
        const mod = originalLoad.call(this, request, parent, isMain);
        return { ...mod, getApiBaseUrl: () => 'https://test123.ngrok-free.app/api' };
      }
      if (request === 'expo-notifications') {
    return {
      scheduleNotificationAsync: async () => 'notif-id',
      AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
    };
    
    // Clear require cache so modules pick up mocked getApiBaseUrl
    Object.keys(require.cache).forEach(key => {
      if (key.includes('tokenRefresh') || key.includes('api/endpoints')) {
        delete require.cache[key];
      }
    });
    
    const { refreshAccessToken, resetTokenRefreshStateForTesting } = require('../src/core/auth/tokenRefresh');
    const { getApiBaseUrl } = require('../src/core/api/endpoints');
    const { setSecureItem, getSecureItem } = require('../src/core/storage/secureStore');
    const axios = require('axios');
    
    resetTokenRefreshStateForTesting();
    secureStoreMap.clear();
    await setSecureItem('refreshToken', 'valid-refresh-token');
    
    let capturedRefreshConfig: any = null;
    const origPost = axios.post;
    axios.post = async (url: string, data: any, config: any) => {
      capturedRefreshConfig = { url, data, config };
      return { data: { data: { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' } } };
    };  
    
    await refreshAccessToken();
    
    assert.strictEqual(capturedRefreshConfig !== null, true, 'refreshAccessToken should make axios.post call');
    assert.strictEqual(capturedRefreshConfig.config?.headers?.['ngrok-skip-browser-warning'], 'true', 'Must attach ngrok-skip-browser-warning for ngrok URLs');
    
    // Reset and test with Render URL
    // Update mock for Render URL
    (Module as any)._load = function (request: string, parent: any, isMain: boolean) {
      if (request === '../api/endpoints' || request.endsWith('/api/endpoints') || request === '../../core/api/endpoints') {
        const mod = originalLoad.call(this, request, parent, isMain);
        return { ...mod, getApiBaseUrl: () => 'https://websocket-chat-app-docker.onrender.com/api' };
      }
      if (request === 'expo-notifications') {
    return {
      scheduleNotificationAsync: async () => 'notif-id',
      AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
    };
    
    Object.keys(require.cache).forEach(key => {
      if (key.includes('tokenRefresh') || key.includes('api/endpoints')) {
        delete require.cache[key];
      }
    });
    
    // Re-require with new mock
    const { refreshAccessToken: refreshAccessToken2, resetTokenRefreshStateForTesting: resetTokenRefreshStateForTesting2 } = require('../src/core/auth/tokenRefresh');
    resetTokenRefreshStateForTesting2();
    capturedRefreshConfig = null;
    
    await refreshAccessToken2();
    
    assert.strictEqual(capturedRefreshConfig.config?.headers?.['ngrok-skip-browser-warning'], undefined, 'Must NOT attach ngrok header for Render URLs');
    
    // Restore
    (Module as any)._load = originalLoad;
    axios.post = origPost;
    
    passed++;
    console.log('✓ Test F: refreshAccessToken attaches ngrok-skip-browser-warning only for ngrok URLs');
  }

  // Test G: Real socketClient.ts onSocketChange + extraHeaders logic (mocking only socket.io-client)
  {
    unmountHooks();
    
    // Use saved original load to bypass top-level mocks for socketClient and endpoints
    const testOriginalLoad = savedOriginalLoad;
    let capturedIoOptions: any = null;
    let capturedSocketUrl: string = '';
    let currentTestSocketUrl = 'https://test123.ngrok-free.app';
    let mockIoSocket: MockSocket | null = null;
    
    // Load the REAL isNgrokUrl from the actual endpoints module to delegate to it
    const realEndpointsModule = require('../src/core/api/endpoints');
    const realIsNgrokUrl = realEndpointsModule.isNgrokUrl;
    
    // Mock socket.io-client's io() to capture the options passed
    // Also mock endpoints.getSocketServerUrl to return our test URL
    (Module as any)._load = function (request: string, parent: any, isMain: boolean) {
      if (request === 'socket.io-client') {
        return {
          io: (url: string, options: any) => {
            capturedSocketUrl = url;
            capturedIoOptions = options;
            mockIoSocket = new MockSocket('real-sock-' + Date.now());
            // Simulate async connect
            setTimeout(() => {
              mockIoSocket!.trigger('connect');
            }, 0);
            return mockIoSocket;
          },
        };
      }
      // Mock endpoints module to return our test socket URL, but delegate isNgrokUrl to REAL implementation
      if (request === '../api/endpoints' || request.endsWith('/api/endpoints') || request === '../../core/api/endpoints') {
        const mod = testOriginalLoad.call(this, request, parent, isMain);
        return { ...mod, getSocketServerUrl: () => currentTestSocketUrl, isNgrokUrl: realIsNgrokUrl };
      }
      if (request === 'expo-secure-store') return mockSecureStore;
      if (request === '@react-native-async-storage/async-storage') return mockAsyncStorage;
      if (request === 'react') return mockReact;
      if (request === 'react-redux') {
        return { useSelector: (sel: any) => sel(mockStore.getState()), useDispatch: () => mockStore.dispatch };
      }
      if (request === 'expo-av') return { Audio: { setAudioModeAsync: async () => {} } };
      if (request === 'react-native') return { Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove: () => {} }) } };
      if (request === 'react-native-webrtc') {
        return {
          RTCPeerConnection: class {
            onicecandidate: any = null; ontrack: any = null; onaddstream: any = null; oniceconnectionstatechange: any = null;
            getSenders() { return []; } addTrack() {}
            createOffer = async () => ({ type: 'offer', sdp: 'mock-sdp' });
            setLocalDescription = async () => {}; close() {}
          },
          RTCSessionDescription: class { init: any; constructor(init: any) { this.init = init; } },
          RTCIceCandidate: class { init: any; constructor(init: any) { this.init = init; } },
          mediaDevices: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => [] }) },
        };
      }
      if (request.endsWith('/storage/database') || request.endsWith('\\storage\\database')) {
        return { saveLocalMessage: async () => {}, deleteLocalChatAtomic: async () => {}, updateOutboxItemStatus: async () => {}, closeDatabase: async () => {} };
      }
      if (request.endsWith('/services/chatSyncService') || request.endsWith('/services/outboxService') || request.endsWith('/services/chatMigrationCoordinator') || request.endsWith('/services/mediaCacheService')) {
        return { syncDeletedChats: async () => {}, reconcileActiveChats: async () => {}, outboxService: { setStore: () => {}, processOutbox: async () => {}, resetForAccountSwitch: () => {} }, chatMigrationCoordinator: { resetForAccountSwitch: () => {} }, mediaCacheService: { resetForAccountSwitch: () => {} } };
      }
      if (request === '../../store' || request.endsWith('/store')) return { store: mockStore };
      return testOriginalLoad.call(this, request, parent, isMain);
    };
    
    // Need to clear require cache for socketClient to pick up new io mock
    Object.keys(require.cache).forEach(key => {
      if (key.includes('socketClient') || key.includes('socketEventBus') || key.includes('api/endpoints')) {
        delete require.cache[key];
      }
    });
    
    const socketClientModule = require('../src/core/socket/socketClient');
    const { socketClient } = socketClientModule;
    const { isNgrokUrl } = require('../src/core/api/endpoints');
    
    // Test 1: socketClient connects with ngrok URL and extraHeaders
    currentTestSocketUrl = 'https://test123.ngrok-free.app';
    
    socketClient.connect('test-token-ngrok');
    await new Promise((r) => setTimeout(r, 20)); // wait for connect
    
    assert.strictEqual(capturedSocketUrl, 'https://test123.ngrok-free.app', 'socketClient should use ngrok socket URL');
    assert.strictEqual(capturedIoOptions?.extraHeaders?.['ngrok-skip-browser-warning'], 'true', 'socketClient must pass ngrok-skip-browser-warning extraHeaders for ngrok URLs');
    assert.strictEqual(capturedIoOptions?.auth?.token, 'test-token-ngrok', 'socketClient must pass auth token');
    
    // Verify onSocketChange callback was triggered
    let socketChangeReceived = false;
    const unsubscribe = socketClient.onSocketChange((s: any) => {
      if (s) socketChangeReceived = true;
    });
    // Trigger change by reconnecting
    socketClient.connect('test-token-ngrok-2');
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(socketChangeReceived, true, 'onSocketChange listener must be called on new connection');
    unsubscribe();
    
    // Test 2: socketClient connects with Render URL (no extraHeaders)
    socketClient.disconnect();
    capturedIoOptions = null;
    capturedSocketUrl = '';
    currentTestSocketUrl = 'https://websocket-chat-app-docker.onrender.com';
    
    // Reload socketClient with new mock URL
    Object.keys(require.cache).forEach(key => {
      if (key.includes('socketClient') || key.includes('socketEventBus')) {
        delete require.cache[key];
      }
    });
    const { socketClient: socketClient2 } = require('../src/core/socket/socketClient');
    
    socketClient2.connect('test-token-render');
    await new Promise((r) => setTimeout(r, 20));
    
    assert.strictEqual(capturedSocketUrl, 'https://websocket-chat-app-docker.onrender.com', 'socketClient should use Render socket URL');
    assert.strictEqual(capturedIoOptions?.extraHeaders, undefined, 'socketClient must NOT pass extraHeaders for Render URLs');
    assert.strictEqual(capturedIoOptions?.auth?.token, 'test-token-render', 'socketClient must pass auth token');
    
    // Test 3: onSocketChange fires on disconnect
    let disconnectReceived = false;
    const unsubscribe2 = socketClient2.onSocketChange((s: any) => {
      if (!s) disconnectReceived = true;
    });
    socketClient2.disconnect();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(disconnectReceived, true, 'onSocketChange listener must be called with null on disconnect');
    unsubscribe2();

    // Test 4: onSocketChange fires immediately for existing socket and runs cleanup on swap & unsubscribe
    const eventsLog: string[] = [];
    socketClient2.connect('test-token-existing');
    await new Promise((r) => setTimeout(r, 20));
    const unsubscribe3 = socketClient2.onSocketChange((s: any) => {
      const tag = s ? `attach:${s.id}` : 'attach:null';
      eventsLog.push(tag);
      return () => {
        eventsLog.push(s ? `detach:${s.id}` : 'detach:null');
      };
    });
    assert.strictEqual(eventsLog.length, 1, 'onSocketChange must fire immediately for already-connected socket');
    assert.ok(eventsLog[0].startsWith('attach:'), 'First event must be attach');

    // Swap socket -> must detach old socket before attaching new socket
    socketClient2.connect('test-token-swap');
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(eventsLog.length >= 3, 'Swap must run prior cleanup and attach new socket');
    assert.ok(eventsLog[1].startsWith('detach:'), 'Second event must be cleanup of previous socket');
    assert.ok(eventsLog[2].startsWith('attach:'), 'Third event must attach new socket');

    // Unsubscribe -> must run cleanup for active socket
    unsubscribe3();
    assert.ok(eventsLog[eventsLog.length - 1].startsWith('detach:'), 'Unsubscribe must invoke latest cleanup');
    socketClient2.disconnect();
    
    // Restore
    (Module as any)._load = originalLoad;
    
    // Restore mock socketClient for subsequent tests
    Object.keys(require.cache).forEach(key => {
      if (key.includes('socketClient') || key.includes('socketEventBus')) {
        delete require.cache[key];
      }
    });
    
    passed++;
    console.log('✓ Test G: Real socketClient onSocketChange + extraHeaders logic verified');
  }

  console.log(`\nALL AUTH/SOCKET/CALL LIFECYCLE TESTS PASSED: ${passed}/7`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

export {};
