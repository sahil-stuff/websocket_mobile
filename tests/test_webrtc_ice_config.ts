// @ts-nocheck
// WebRTC ICE configuration validation unit test
// Tests free public STUN/TURN servers, no private IPs, and ICE candidate buffering/flushing logic

/** 
 * WebRTC ICE Config Regression Suite
 * 
 * Verifies:
 * 1. Free public STUN/TURN servers are present in the ICE config (ICE_SERVERS from webrtcHelper.ts)
 * 2. No hardcoded localhost, 127.0.0.1, or private LAN IP ICE servers exist
 * 3. ICE candidate buffering/flushing logic handles candidates arriving before setRemoteDescription
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const assert = require('assert');
const Module = require('module');

// --- Mock React Native WebRTC module for testing the real webrtcHelper functions ---
const mockRTCIceCandidate = class {
  constructor(init) { this.init = init; }
  toJSON() { return this.init; }
};

const mockRTCSessionDescription = class {
  constructor(init) { this.init = init; }
};

const mockRTCPeerConnection = class {
  constructor(config) {
    this.config = config;
    this.localDescription = null;
    this.remoteDescription = null;
    this.onicecandidate = null;
    this.oniceconnectionstatechange = null;
    this.onconnectionstatechange = null;
    this.ontrack = null;
    this.iceConnectionState = 'new';
    this.connectionState = 'new';
    this.signalingState = 'stable';
    // Track addIceCandidate calls for Test 3 verification
    this.addIceCandidateCalls = [];
  }

  getSenders() { return []; }
  addTrack() {}
  addStream() {}
  
  createOffer = async () => ({ type: 'offer', sdp: 'mock-sdp' });
  createAnswer = async () => ({ type: 'answer', sdp: 'mock-sdp-answer' });
  
  setLocalDescription = async (desc) => { this.localDescription = desc; };
  setRemoteDescription = async (desc) => { this.remoteDescription = desc; };
  
  addIceCandidate = async (candidate) => {
    // Match real react-native-webrtc behavior: throw InvalidStateError if remoteDescription not set
    if (!this.remoteDescription) {
      const err = new Error('InvalidStateError: Cannot add ICE candidate before remoteDescription is set');
      err.name = 'InvalidStateError';
      throw err;
    }
    this.addIceCandidateCalls.push(candidate);
  };
  close() {}
};

// Mock the react-native-webrtc module that webrtcHelper imports
const mockWebrtcModule = {
  mediaDevices: {
    getUserMedia: async () => ({ 
      getTracks: () => [], 
      getAudioTracks: () => [], 
      getVideoTracks: () => [] 
    })
  },
  RTCPeerConnection: mockRTCPeerConnection,
  RTCSessionDescription: mockRTCSessionDescription,
  RTCIceCandidate: mockRTCIceCandidate,
  RTCView: {},
};

// --- Mock socketClient for useCallManager (not used in these tests but required for module loading) ---
const mockSocket = {
  id: 'mock-socket',
  connected: true,
  handlers: new Map(),
  emitted: [],
  
  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return this;
  },
  
  off(event, fn) {
    if (!this.handlers.has(event)) return this;
    if (fn) this.handlers.get(event).delete(fn);
    else this.handlers.delete(event);
    return this;
  },
  
  emit(event, data) {
    this.emitted.push({ event, data });
    return true;
  },
  
  trigger(event, data) {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) fn(data);
  },
  
  disconnect() { this.connected = false; },
};

const socketChangeListeners = new Set();
let currentMockSocket = mockSocket;

const mockSocketClient = {
  getSocket: () => currentMockSocket,
  isConnected: () => currentMockSocket?.connected ?? false,
  disconnect: () => { currentMockSocket = null; socketChangeListeners.forEach(l => l(null)); },
  onSocketChange: (listener) => {
    socketChangeListeners.add(listener);
    return () => socketChangeListeners.delete(listener);
  },
  setMockSocket: (next) => {
    currentMockSocket = next;
    socketChangeListeners.forEach(l => l(next));
  },
};

// --- Mock React hooks harness (same pattern as test_auth_socket_call_lifecycle.ts) ---
const hookSlots = [];
let hookIndex = 0;
let pendingEffects = [];
const activeCleanups = new Map();

const mockReact = {
  useState: (initial) => {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = typeof initial === 'function' ? initial() : initial;
    }
    const setState = (updater) => {
      hookSlots[idx] = typeof updater === 'function' ? updater(hookSlots[idx]) : updater;
    };
    return [hookSlots[idx], setState];
  },
  useRef: (initial) => {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = { current: initial };
    }
    return hookSlots[idx];
  },
  useCallback: (fn) => fn,
  useEffect: (create, deps) => {
    const idx = hookIndex++;
    pendingEffects.push({ idx, create, deps });
  },
};

function renderHook(fn) {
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

// --- Mock store ---
const dispatchedActions = [];
const mockStore = {
  dispatch: (action) => dispatchedActions.push(action),
  getState: () => ({ auth: { user: { _id: 'caller-1', name: 'Caller' } } }),
};

// --- Intercept Module._load ---
// Mock react-native-webrtc so the real webrtcHelper.ts can load and export ICE_SERVERS
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'expo-secure-store') return { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} };
  if (request === '@react-native-async-storage/async-storage') return { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  if (request === 'react') return mockReact;
  if (request === 'react-redux') return { useSelector: (sel) => sel(mockStore.getState()), useDispatch: () => mockStore.dispatch };
  if (request === 'expo-av') return { Audio: { requestPermissionsAsync: async () => {}, setAudioModeAsync: async () => {} } };
  if (request === 'react-native') return { Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove: () => {} }) } };
  if (request === 'react-native-webrtc') return mockWebrtcModule;
  if (request === '../core/socket/socketClient' || request.endsWith('/core/socket/socketClient')) return { socketClient: mockSocketClient };
  if (request === '../core/api/endpoints' || request.endsWith('/core/api/endpoints')) return { 
    ENDPOINTS: { CALLS: { INITIATE: '/calls/initiate', JOIN: (id) => '/calls/' + id + '/join' } },
    getSocketServerUrl: () => 'https://test.ngrok-free.app',
    isNgrokUrl: () => true 
  };
  if (request === '../core/api/axiosClient' || request.endsWith('/core/api/axiosClient')) return { 
    axiosClient: { post: async () => ({ data: { data: { _id: 'call-123' } } }), defaults: { adapter: async () => {} } },
    performCoordinatedLogout: async () => {},
    resetAuthInterceptorStateForTesting: () => {}
  };
  if (request === '../store' || request.endsWith('/store')) return { store: mockStore };
  // IMPORTANT: Do NOT mock '../utils/webrtcHelper' - we want to test the REAL module
  return originalLoad.call(this, request, parent, isMain);
};

async function runTests() {
  // ============================================================
  // TEST 1: ICE_SERVERS contains free public STUN/TURN servers
  // ============================================================
  {
    const { ICE_SERVERS } = require('../src/utils/webrtcHelper');
    const iceServers = ICE_SERVERS.iceServers;
    
    assert.ok(Array.isArray(iceServers) && iceServers.length > 0, 'ICE_SERVERS.iceServers must be a non-empty array');
    
    // Verify STUN servers present (Google public STUN)
    const stunServers = iceServers.filter((s) => typeof s.urls === 'string' && s.urls.startsWith('stun:'));
    assert.ok(stunServers.length >= 2, 'Expected at least 2 STUN servers, found ' + stunServers.length);
    assert.ok(stunServers.some((s) => s.urls.includes('stun.l.google.com:19302')), 'Must include stun.l.google.com:19302');
    assert.ok(stunServers.some((s) => s.urls.includes('stun1.l.google.com:19302')), 'Must include stun1.l.google.com:19302');
    
    // Verify TURN servers present (openrelay.metered.ca free public TURN)
    const turnServers = iceServers.filter((s) => typeof s.urls === 'string' && (s.urls.startsWith('turn:') || s.urls.startsWith('turns:')));
    assert.ok(turnServers.length >= 3, 'Expected at least 3 TURN servers (TCP 80, TCP 443, TLS 443), found ' + turnServers.length);
    
    const hasTurnTcp80 = turnServers.some((s) => s.urls === 'turn:openrelay.metered.ca:80');
    const hasTurnTcp443 = turnServers.some((s) => s.urls === 'turn:openrelay.metered.ca:443');
    const hasTurnsTls443 = turnServers.some((s) => s.urls === 'turns:openrelay.metered.ca:443');
    
    assert.ok(hasTurnTcp80, 'Must include turn:openrelay.metered.ca:80 (TCP 80)');
    assert.ok(hasTurnTcp443, 'Must include turn:openrelay.metered.ca:443 (TCP 443)');
    assert.ok(hasTurnsTls443, 'Must include turns:openrelay.metered.ca:443 (TLS 443)');
    
    // Verify TURN credentials are present
    turnServers.forEach((s) => {
      assert.ok(s.username === 'openrelayproject', 'TURN username must be openrelayproject');
      assert.ok(s.credential === 'openrelayproject', 'TURN credential must be openrelayproject');
    });
    
    console.log('\u2713 Test 1: ICE_SERVERS contains free public STUN (Google) and TURN (openrelay.metered.ca) servers');
  }

  // ============================================================
  // TEST 2: No hardcoded localhost, 127.0.0.1, or private LAN IPs
  // ============================================================
  {
    const { ICE_SERVERS } = require('../src/utils/webrtcHelper');
    const iceServers = ICE_SERVERS.iceServers;
    
    const forbiddenPatterns = [
      'localhost',
      '127.0.0.1',
      '0.0.0.0',
      '10.0.2.2',  // Android emulator special IP
      '10.',       // RFC1918 10.0.0.0/8
      '172.16.',   // RFC1918 172.16.0.0/12 (partial check)
      '172.17.', 
      '172.18.',
      '172.19.',
      '172.20.',
      '172.21.',
      '172.22.',
      '172.23.',
      '172.24.',
      '172.25.',
      '172.26.',
      '172.27.',
      '172.28.',
      '172.29.',
      '172.30.',
      '172.31.',
      '192.168.',  // RFC1918 192.168.0.0/16
      '169.254.',  // Link-local
    ];
    
    for (const server of iceServers) {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      for (const url of urls) {
        for (const pattern of forbiddenPatterns) {
          assert.ok(!url.includes(pattern), 'ICE server URL must not contain private IP/localhost pattern "' + pattern + '": ' + url);
        }
      }
    }
    
    console.log('\u2713 Test 2: ICE_SERVERS contains no localhost, 127.0.0.1, or private LAN IP addresses');
  }
  
  // ============================================================
  // TEST 3: drainIceCandidateQueue handles candidates with and without remoteDescription
  // ============================================================
  {
    // Test the REAL drainIceCandidateQueue function from webrtcHelper.ts with mocked RTCPeerConnection/RTCIceCandidate
    // Real WebRTC throws InvalidStateError if addIceCandidate called before setRemoteDescription.
    // The production drainIceCandidateQueue guards against this by checking pc.remoteDescription first.
    const { drainIceCandidateQueue, RTCPeerConnection: RealRTCPeerConnection, RTCIceCandidate: RealRTCIceCandidate } = require('../src/utils/webrtcHelper');
    
    // Create a fresh PC with no remote description using the REAL RTCPeerConnection from webrtcHelper (which is our mock)
    const testPc = new RealRTCPeerConnection({ iceServers: [] });
    const queuedCandidates = [
      { candidate: 'candidate:1 1 UDP 2122260223 192.168.1.100 54321 typ host', sdpMid: '0', sdpMLineIndex: 0 },
      { candidate: 'candidate:2 1 UDP 2122260222 192.168.1.100 54322 typ srflx', sdpMid: '0', sdpMLineIndex: 0 },
    ];
    
    // Call drainIceCandidateQueue BEFORE remoteDescription is set
    // The production code guards against InvalidStateError and returns early without calling addIceCandidate
    await drainIceCandidateQueue(testPc, queuedCandidates);
    
    // Assert: addIceCandidate should NOT be called (0 times) because production code checks remoteDescription
    assert.strictEqual(testPc.addIceCandidateCalls.length, 0, 'Expected addIceCandidate NOT called when remoteDescription is not set (production guard)');
    
    // Now set remoteDescription and drain again - should flush all queued candidates
    testPc.remoteDescription = { type: 'offer', sdp: 'mock-sdp' };
    const moreCandidates = [
      { candidate: 'candidate:3 1 UDP 2122260221 192.168.1.100 54323 typ relay', sdpMid: '0', sdpMLineIndex: 0 },
    ];
    // Drain the originally queued candidates + the new one
    await drainIceCandidateQueue(testPc, [...queuedCandidates, ...moreCandidates]);
    
    // Assert: addIceCandidate IS called for all 3 candidates after remoteDescription is set
    assert.strictEqual(testPc.addIceCandidateCalls.length, 3, 'Expected addIceCandidate called for all 3 candidates after remoteDescription is set');
    assert.deepStrictEqual(testPc.addIceCandidateCalls[0].init, queuedCandidates[0], 'First addIceCandidate call should have correct candidate');
    assert.deepStrictEqual(testPc.addIceCandidateCalls[1].init, queuedCandidates[1], 'Second addIceCandidate call should have correct candidate');
    assert.deepStrictEqual(testPc.addIceCandidateCalls[2].init, moreCandidates[0], 'Third addIceCandidate call should have correct candidate after remoteDescription is set');
    
    console.log('\u2713 Test 3: drainIceCandidateQueue guards against InvalidStateError when remoteDescription not set (0 calls), flushes all candidates after setRemoteDescription (3 calls)');
  }

  console.log('\n=== ALL WEBRTC ICE CONFIG TESTS PASSED ===');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

export {};
