/**
 * ASTRA P0-CALL Mobile Call Isolation & Cleanup Test Suite
 *
 * Exercises `isStrictCallMatch` and `useCallManager` runtime behavior using `Module._load`
 * with deterministic mocks for React hooks, Redux, Socket.IO, Axios, Expo AV, and WebRTC.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

// --- Minimal Deterministic React Hook Harness ---
interface HookSlot {
  value: any;
}

let hookSlots: HookSlot[] = [];
let hookCursor = 0;
let pendingEffects: Array<{ effect: () => void | (() => void); cleanup?: () => void }> = [];
let activeEffectCleanups: Array<() => void> = [];
let currentUserState: { _id: string; name: string } | null = { _id: 'user_A', name: 'Alice' };

function resetHookHarness() {
  for (const cleanup of activeEffectCleanups) {
    try {
      cleanup();
    } catch {}
  }
  activeEffectCleanups = [];
  for (const eff of pendingEffects) {
    if (typeof eff.cleanup === 'function') {
      try {
        eff.cleanup();
      } catch {}
    }
  }
  hookSlots = [];
  hookCursor = 0;
  pendingEffects = [];
  currentUserState = { _id: 'user_A', name: 'Alice' };
}

function beginRender() {
  hookCursor = 0;
  pendingEffects = [];
}

function runEffects() {
  for (const cleanup of activeEffectCleanups) {
    try {
      cleanup();
    } catch {}
  }
  activeEffectCleanups = [];
  for (const entry of pendingEffects) {
    if (typeof entry.cleanup === 'function') {
      try {
        entry.cleanup();
      } catch {}
    }
    const res = entry.effect();
    if (typeof res === 'function') {
      entry.cleanup = res;
      activeEffectCleanups.push(res);
    }
  }
}

function runEffectCleanups() {
  for (const entry of pendingEffects) {
    if (typeof entry.cleanup === 'function') {
      entry.cleanup();
      entry.cleanup = undefined;
    }
  }
}

const mockReact = {
  useState<T>(initial: T | (() => T)): [T, (updater: T | ((prev: T) => T)) => void] {
    const idx = hookCursor++;
    if (!hookSlots[idx]) {
      hookSlots[idx] = { value: typeof initial === 'function' ? (initial as () => T)() : initial };
    }
    const setState = (updater: T | ((prev: T) => T)) => {
      const prev = hookSlots[idx].value;
      hookSlots[idx].value = typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
    };
    return [hookSlots[idx].value, setState];
  },
  useRef<T>(initial: T): { current: T } {
    const idx = hookCursor++;
    if (!hookSlots[idx]) {
      hookSlots[idx] = { value: { current: initial } };
    }
    return hookSlots[idx].value;
  },
  useCallback<T extends Function>(fn: T, _deps?: any[]): T {
    return fn;
  },
  useEffect(effect: () => void | (() => void), _deps?: any[]) {
    pendingEffects.push({ effect });
  }
};

// --- Mock Socket, WebRTC, Media, and HTTP ---
class MockSocket {
  listeners: Map<string, Set<Function>> = new Map();
  emitted: Array<{ event: string; payload: any }> = [];

  on(event: string, fn: Function) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
  }

  off(event: string, fn?: Function) {
    if (!fn) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.get(event)?.delete(fn);
  }

  emit(event: string, payload: any) {
    this.emitted.push({ event, payload });
  }

  async triggerServerEvent(event: string, payload: any) {
    const fns = Array.from(this.listeners.get(event) || []);
    for (const fn of fns) {
      await fn(payload);
    }
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size || 0;
  }
}

interface MockTrack {
  id: string;
  kind: 'audio' | 'video';
  enabled: boolean;
  stopped: boolean;
  stop: () => void;
}

function createMockStream() {
  const audioTrack: MockTrack = {
    id: `audio_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'audio',
    enabled: true,
    stopped: false,
    stop() {
      this.stopped = true;
    }
  };
  const videoTrack: MockTrack = {
    id: `video_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'video',
    enabled: true,
    stopped: false,
    stop() {
      this.stopped = true;
    }
  };
  return {
    audioTrack,
    videoTrack,
    stream: {
      getTracks: () => [audioTrack, videoTrack],
      getAudioTracks: () => [audioTrack],
      getVideoTracks: () => [videoTrack]
    }
  };
}

let createdPeerConnections: MockRTCPeerConnection[] = [];

class MockRTCPeerConnection {
  closed = false;
  remoteDescription: any = null;
  localDescription: any = null;
  addedIceCandidates: any[] = [];
  onicecandidate: ((e: any) => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((e: any) => void) | null = null;

  constructor(_config?: any) {
    createdPeerConnections.push(this);
  }

  getSenders() {
    return [];
  }

  addTrack(_track: any, _stream: any) {}

  async createOffer() {
    return { type: 'offer', sdp: 'mock-offer-sdp' };
  }

  async createAnswer() {
    return { type: 'answer', sdp: 'mock-answer-sdp' };
  }

  async setLocalDescription(desc: any) {
    this.localDescription = desc;
  }

  async setRemoteDescription(desc: any) {
    this.remoteDescription = desc;
  }

  async addIceCandidate(candidate: any) {
    this.addedIceCandidates.push(candidate);
  }

  close() {
    this.closed = true;
  }
}

let activeMockSocket = new MockSocket();
let nextMockStreamBundle = createMockStream();
let axiosPostHandler: (url: string, body?: any) => Promise<any> = async () => ({
  data: { data: { _id: 'call_default' } }
});

// Install Module._load mocks BEFORE requiring useCallManager
const originalLoad = Module._load;
Module._load = function patchedLoad(request: string, parent: any, isMain: boolean) {
  if (request === 'react') {
    return mockReact;
  }
  if (request === 'react-redux') {
    return {
      useSelector: (selector: any) => selector({ auth: { user: currentUserState } })
    };
  }
  if (request === 'expo-av') {
    return {
      Audio: {
        setAudioModeAsync: async () => {},
        INTERRUPTION_MODE_IOS_DO_NOT_MIX: 1,
        INTERRUPTION_MODE_ANDROID_DO_NOT_MIX: 1
      }
    };
  }
  if (request === 'react-native-webrtc') {
    return {
      MediaStream: class MockMediaStream {},
      RTCPeerConnection: MockRTCPeerConnection,
      RTCSessionDescription: class MockRTCSessionDescription {
        constructor(public init: any) {}
      },
      RTCIceCandidate: class MockRTCIceCandidate {
        constructor(public init: any) {}
      }
    };
  }
  if (request === '../core/socket/socketClient' || request.endsWith('/core/socket/socketClient')) {
    return {
      socketClient: {
        getSocket: () => activeMockSocket,
        isConnected: () => true,
        onSocketChange: (listener: (socket: any) => void | (() => void)) => {
          let cleanup: void | (() => void);
          if (activeMockSocket) {
            cleanup = listener(activeMockSocket);
          }
          return () => {
            if (typeof cleanup === 'function') {
              cleanup();
            }
          };
        }
      }
    };
  }
  if (request === '../core/api/axiosClient' || request.endsWith('/core/api/axiosClient')) {
    return {
      axiosClient: {
        post: (url: string, body?: any) => axiosPostHandler(url, body),
        get: async () => ({ data: {} })
      }
    };
  }
  if (request === '../core/api/endpoints' || request.endsWith('/core/api/endpoints')) {
    return {
      ENDPOINTS: {
        CALLS: {
          INITIATE: '/calls/initiate',
          JOIN: (id: string) => `/calls/${id}/join`
        }
      }
    };
  }
  if (request === '../utils/webrtcHelper' || request.endsWith('/utils/webrtcHelper')) {
    return {
      mediaDevices: {
        getUserMedia: async () => nextMockStreamBundle.stream
      },
      RTCPeerConnection: MockRTCPeerConnection,
      RTCSessionDescription: class MockRTCSessionDescription {
        type: string;
        sdp: string;
        constructor(init: any) {
          this.type = init?.type;
          this.sdp = init?.sdp;
        }
      },
      RTCIceCandidate: class MockRTCIceCandidate {
        candidate: string;
        constructor(init: any) {
          this.candidate = init?.candidate;
        }
      },
      ICE_SERVERS: { iceServers: [] },
      configureAudioMode: async () => {},
      getLocalMediaStream: async () => nextMockStreamBundle.stream,
      attachLocalTracks: () => {},
      drainIceCandidateQueue: async (pc: any, queue: any[]) => {
        for (const c of queue) {
          await pc.addIceCandidate(c);
        }
      }
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Require real useCallManager module after mocks are wired
// eslint-disable-next-line @typescript-eslint/no-var-requires
const useCallManagerModule = require('../src/hooks/useCallManager') as {
  useCallManager: (
    callId?: string,
    callType?: string,
    isVoiceChannel?: boolean,
    initialRole?: 'host' | 'co-host' | 'speaker' | 'listener',
    roomMode?: 'STANDARD' | 'SPATIAL'
  ) => any;
  isStrictCallMatch?: (...args: any[]) => boolean;
};

function resetTestEnv() {
  resetHookHarness();
  activeMockSocket = new MockSocket();
  createdPeerConnections = [];
  nextMockStreamBundle = createMockStream();
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_default' } } });
}

function invokeStrictCallMatch(opts: {
  eventCallId?: string;
  channelId?: string;
  fromUser?: string;
  activeCallId?: string | null;
  initialCallId?: string | null;
  recipientId?: string | null;
  isVoiceChannel?: boolean;
}): boolean {
  const fn = useCallManagerModule.isStrictCallMatch;
  assert(typeof fn === 'function', 'isStrictCallMatch must be exported from src/hooks/useCallManager.ts');
  if (fn.length === 2) {
    return fn(
      {
        isVoiceChannel: opts.isVoiceChannel ?? false,
        activeCallId: opts.activeCallId ?? null,
        initialCallId: opts.initialCallId ?? null,
        recipientId: opts.recipientId ?? null
      },
      {
        eventCallId: opts.eventCallId,
        fromUser: opts.fromUser,
        channelId: opts.channelId
      }
    );
  }
  if (fn.length === 1) {
    return fn({
      eventCallId: opts.eventCallId,
      channelId: opts.channelId,
      eventChannelId: opts.channelId,
      fromUser: opts.fromUser,
      callId: opts.activeCallId,
      activeCallId: opts.activeCallId,
      currentCallId: opts.activeCallId,
      initialCallId: opts.initialCallId,
      recipientId: opts.recipientId,
      isVoiceChannel: opts.isVoiceChannel ?? false
    });
  }
  return fn(
    opts.eventCallId,
    opts.fromUser,
    opts.activeCallId,
    opts.initialCallId,
    opts.recipientId,
    opts.isVoiceChannel ?? false,
    opts.channelId
  );
}

// --- 1. Direct isStrictCallMatch Unit Tests ---

async function test1_IsStrictCallMatch_MatchingCallId() {
  const matched = invokeStrictCallMatch({
    eventCallId: 'call_100',
    fromUser: 'user_B',
    activeCallId: 'call_100',
    initialCallId: null,
    recipientId: 'user_B',
    isVoiceChannel: false
  });
  assert(matched === true, 'matching callId should return true');
}

async function test2_IsStrictCallMatch_MismatchedCallIdEvenSameUser() {
  const matched = invokeStrictCallMatch({
    eventCallId: 'call_OTHER',
    fromUser: 'user_B', // Same fromUser, different callId!
    activeCallId: 'call_100',
    initialCallId: 'call_100',
    recipientId: 'user_B',
    isVoiceChannel: false
  });
  assert(matched === false, 'mismatched callId must return false even when fromUser matches');
}

async function test3_IsStrictCallMatch_UnrelatedFromUserWhenEventCallIdAbsent() {
  const matched = invokeStrictCallMatch({
    eventCallId: undefined,
    fromUser: 'user_STRANGER',
    activeCallId: 'call_100',
    initialCallId: 'call_100',
    recipientId: 'user_B',
    isVoiceChannel: false
  });
  assert(matched === false, 'unrelated fromUser when eventCallId is absent must return false');
}

async function test4_IsStrictCallMatch_MissingBothEventCallIdAndFromUser() {
  const matched = invokeStrictCallMatch({
    eventCallId: undefined,
    fromUser: undefined,
    activeCallId: 'call_100',
    initialCallId: 'call_100',
    recipientId: 'user_B',
    isVoiceChannel: false
  });
  assert(matched === false, 'missing both eventCallId and fromUser must return false');
}

async function test5_IsStrictCallMatch_VoiceChannelMatchingAndMismatchedChannelId() {
  const matched = invokeStrictCallMatch({
    channelId: 'vc_room_1',
    eventCallId: 'vc_room_1',
    fromUser: 'user_B',
    activeCallId: 'vc_room_1',
    initialCallId: 'vc_room_1',
    isVoiceChannel: true
  });
  assert(matched === true, 'isVoiceChannel: true with matching channelId should return true');

  const mismatched = invokeStrictCallMatch({
    channelId: 'vc_room_OTHER',
    eventCallId: 'vc_room_OTHER',
    fromUser: 'user_B',
    activeCallId: 'vc_room_1',
    initialCallId: 'vc_room_1',
    isVoiceChannel: true
  });
  assert(mismatched === false, 'isVoiceChannel: true with mismatched channelId must return false');
}

// --- 2. useCallManager / cleanup() & Signaling Isolation Tests ---

async function test6_CleanupClosesPCsStopsTracksAndClearsIceQueue() {
  resetTestEnv();
  const streamBundle = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_cleanup_1' } } });

  beginRender();
  const hook = useCallManagerModule.useCallManager('call_cleanup_1', 'video', false);
  runEffects();

  await hook.initiateCall('user_B', 'video');

  // Queue an ICE candidate before remoteDescription is set
  await activeMockSocket.triggerServerEvent('call:ice-candidate', {
    callId: 'call_cleanup_1',
    from: 'user_B',
    candidate: { candidate: 'candidate:stale-from-first-call' }
  });

  // Trigger an incoming offer to create a peer connection
  await activeMockSocket.triggerServerEvent('call:offer', {
    callId: 'call_cleanup_1',
    from: 'user_B',
    offer: { type: 'offer', sdp: 'v=0' }
  });

  assert(createdPeerConnections.length >= 1, 'at least one RTCPeerConnection should be created');
  const firstPc = createdPeerConnections[0];

  // Now leaveCall() -> triggers cleanup()
  await hook.leaveCall();

  assert(firstPc.closed === true, 'cleanup() must close active peerConnections');
  assert(streamBundle.audioTrack.stopped === true, 'cleanup() must stop local audio track');
  assert(streamBundle.videoTrack.stopped === true, 'cleanup() must stop local video track');

  // Re-render to read updated state and start a fresh call to verify iceCandidateQueue was cleared
  beginRender();
  const hookAfter = useCallManagerModule.useCallManager('call_cleanup_2', 'video', false);
  assert(hookAfter.state.localStream === null, 'cleanup() must nullify localStream in state');

  // Create a new PC on the next session; stale candidate from call_cleanup_1 must NOT be drained into it
  nextMockStreamBundle = createMockStream();
  await activeMockSocket.triggerServerEvent('call:offer', {
    callId: 'call_cleanup_1',
    from: 'user_B',
    offer: { type: 'offer', sdp: 'v=0-second' }
  });
  if (createdPeerConnections.length > 1) {
    const secondPc = createdPeerConnections[1];
    const leaked = secondPc.addedIceCandidates.some(
      (c: any) => c?.candidate === 'candidate:stale-from-first-call'
    );
    assert(!leaked, 'iceCandidateQueue must be cleared on cleanup() so stale candidates do not leak');
  }
}

async function test7_SpatialMoveMadeListenerRemovedOnStandardVoiceChannelCleanup() {
  resetTestEnv();
  beginRender();
  useCallManagerModule.useCallManager('vc_std_1', 'audio', true, 'speaker', 'STANDARD');
  runEffects();

  const registeredCount = activeMockSocket.listenerCount('spatial:move-made');
  runEffectCleanups();
  const afterCleanupCount = activeMockSocket.listenerCount('spatial:move-made');

  assert(
    afterCleanupCount === 0,
    `spatial:move-made listener must be removed on STANDARD voice channel cleanup (was ${registeredCount}, remaining ${afterCleanupCount})`
  );
}

async function test8_CallCancelledAndDeclinedHandlingWithIsolation() {
  resetTestEnv();
  const streamBundle = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_active_1' } } });

  beginRender();
  let hook = useCallManagerModule.useCallManager('call_active_1', 'audio', false);
  runEffects();

  await hook.initiateCall('user_B', 'audio');

  // Mismatched call:cancelled must be ignored
  await activeMockSocket.triggerServerEvent('call:cancelled', {
    callId: 'call_UNRELATED_999',
    reason: 'glare'
  });
  beginRender();
  hook = useCallManagerModule.useCallManager('call_active_1', 'audio', false);
  assert(hook.callStatus !== 'ended', 'mismatched call:cancelled must not end active call');

  // Matching call:cancelled must clean up and end call
  await activeMockSocket.triggerServerEvent('call:cancelled', {
    callId: 'call_active_1',
    reason: 'glare'
  });
  beginRender();
  hook = useCallManagerModule.useCallManager('call_active_1', 'audio', false);
  assert(hook.callStatus === 'ended', 'matching call:cancelled must transition status to ended');
  assert(streamBundle.audioTrack.stopped === true, 'matching call:cancelled must stop media tracks via cleanup()');

  // Now verify call:ended with reason: 'declined'
  resetTestEnv();
  const streamBundle2 = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_active_2' } } });

  beginRender();
  let hook2 = useCallManagerModule.useCallManager('call_active_2', 'audio', false);
  runEffects();
  await hook2.initiateCall('user_B', 'audio');

  await activeMockSocket.triggerServerEvent('call:ended', {
    callId: 'call_active_2',
    reason: 'declined',
    duration: 0
  });

  beginRender();
  hook2 = useCallManagerModule.useCallManager('call_active_2', 'audio', false);
  assert(hook2.callStatus === 'ended', 'call:ended with reason: "declined" must transition status to ended');
  assert(streamBundle2.audioTrack.stopped === true, 'call:ended with reason: "declined" must stop media tracks');
}

// --- 3. Regression Tests for handleCallAccepted Isolation & cleanup() ---

async function test9_HandleCallAccepted_IgnoresMismatchedCallId() {
  resetTestEnv();
  const streamBundle = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_accepted_1' } } });

  try {
    beginRender();
    let hook = useCallManagerModule.useCallManager('call_accepted_1', 'video', false);
    runEffects();

    await hook.initiateCall('user_B', 'video');
    beginRender();
    hook = useCallManagerModule.useCallManager('call_accepted_1', 'video', false);

    assert(hook.callStatus === 'ringing' || hook.callStatus === 'connecting', 'call should be in connecting/ringing state');

    // Trigger call:accepted with MISMATCHED callId - should be ignored
    await activeMockSocket.triggerServerEvent('call:accepted', {
      callId: 'call_MISMATCHED_999',
      acceptedBy: 'user_B',
      from: 'user_B'
    });

    beginRender();
    hook = useCallManagerModule.useCallManager('call_accepted_1', 'video', false);

    assert(hook.callStatus !== 'connected', 'mismatched call:accepted must NOT transition status to connected');
    assert(hook.callStatus === 'ringing' || hook.callStatus === 'connecting', 'status should remain connecting/ringing');

    const participantsBefore = hook.state.participants.size;
    assert(participantsBefore === 1, 'participants should remain unchanged (only the initial recipient)');

    const offerEmitted = activeMockSocket.emitted.some(e => e.event === 'call:offer');
    assert(!offerEmitted, 'mismatched call:accepted must NOT emit call:offer');

    // Now trigger call:accepted with MATCHING callId - should proceed
    await activeMockSocket.triggerServerEvent('call:accepted', {
      callId: 'call_accepted_1',
      acceptedBy: 'user_B',
      from: 'user_B'
    });

    beginRender();
    hook = useCallManagerModule.useCallManager('call_accepted_1', 'video', false);

    assert(hook.callStatus === 'connected', 'matching call:accepted must transition status to connected');
  } finally {
    resetHookHarness();
  }
}

async function test10_Cleanup_StopsLocalAndRemoteTracks_ClearsParticipantsSafely() {
  resetTestEnv();
  
  // Use the global nextMockStreamBundle for local stream (set by resetTestEnv)
  const localStreamBundle = nextMockStreamBundle;
  // Create a separate bundle for remote participant
  const remoteStreamBundle1 = createMockStream();
  
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_cleanup_tracks_1' } } });

  beginRender();
  let hook = useCallManagerModule.useCallManager('call_cleanup_tracks_1', 'video', false);
  runEffects();

  await hook.initiateCall('user_B', 'video');
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_tracks_1', 'video', false);

  // Simulate remote participant joining with stream (ontrack)
  await activeMockSocket.triggerServerEvent('call:offer', {
    callId: 'call_cleanup_tracks_1',
    from: 'user_B',
    offer: { type: 'offer', sdp: 'v=0' }
  });

  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_tracks_1', 'video', false);
  
  assert(hook.state.participants.size >= 1, 'participant should be added after offer');
  
  // Get the participant and simulate stream being set (via ontrack)
  const participant = Array.from(hook.state.participants.values())[0] as any;
  participant.stream = remoteStreamBundle1.stream;
  
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_tracks_1', 'video', false);

  // Now call leaveCall() which triggers cleanup()
  await hook.leaveCall();
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_tracks_1', 'video', false);

  // Verify local tracks stopped (uses global nextMockStreamBundle)
  assert(localStreamBundle.audioTrack.stopped === true, 'cleanup() must stop local audio track');
  assert(localStreamBundle.videoTrack.stopped === true, 'cleanup() must stop local video track');
  
  // Verify remote participant tracks stopped
  assert(remoteStreamBundle1.audioTrack.stopped === true, 'cleanup() must stop remote participant audio track');
  assert(remoteStreamBundle1.videoTrack.stopped === true, 'cleanup() must stop remote participant video track');
  
  // Verify participants Map is cleared
  assert(hook.state.participants.size === 0, 'cleanup() must clear participants Map');
  
  // Verify localStream is nullified
  assert(hook.state.localStream === null, 'cleanup() must nullify localStream in state');
}

async function test11_Cleanup_HandlesAbsentOrPartialStreamsWithoutThrowing() {
  resetTestEnv();
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_cleanup_partial_1' } } });

  beginRender();
  let hook = useCallManagerModule.useCallManager('call_cleanup_partial_1', 'audio', false);
  runEffects();

  await hook.initiateCall('user_B', 'audio');
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_partial_1', 'audio', false);

  // Add a participant WITHOUT a stream (partial mock)
  await activeMockSocket.triggerServerEvent('call:user-joined', {
    userId: 'user_B',
    userName: 'Bob',
    role: 'speaker'
  });

  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_partial_1', 'audio', false);
  
  assert(hook.state.participants.size === 1, 'participant should exist');
  const participant = hook.state.participants.get('user_B');
  assert(participant !== undefined, 'participant should be retrievable');
  // participant.stream is undefined - this should not cause cleanup to throw
  
  // Also test with participant having stream but no getTracks function
  const participant2 = hook.state.participants.get('user_B')!;
  participant2.stream = { someProp: 'not a real stream' }; // missing getTracks
  
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_partial_1', 'audio', false);

  // This should not throw
  await hook.leaveCall();
  beginRender();
  hook = useCallManagerModule.useCallManager('call_cleanup_partial_1', 'audio', false);
  
  assert(hook.state.participants.size === 0, 'cleanup() must clear participants even with malformed streams');
  assert(hook.state.localStream === null, 'cleanup() must nullify localStream');
}

async function test12_UnrelatedCallAcceptedAndCallEnded_DoNotAffectActiveCall() {
  resetTestEnv();
  const activeStreamBundle = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'call_ACTIVE_100' } } });

  beginRender();
  let hook = useCallManagerModule.useCallManager('call_ACTIVE_100', 'video', false);
  runEffects();

  await hook.initiateCall('user_B', 'video');
  beginRender();
  hook = useCallManagerModule.useCallManager('call_ACTIVE_100', 'video', false);
  
  // Simulate call being connected (add participant, set status)
  await activeMockSocket.triggerServerEvent('call:accepted', {
    callId: 'call_ACTIVE_100',
    acceptedBy: 'user_B',
    from: 'user_B'
  });
  beginRender();
  hook = useCallManagerModule.useCallManager('call_ACTIVE_100', 'video', false);
  
  assert(hook.callStatus === 'connected', 'active call should be connected');
  assert(hook.state.participants.size === 1, 'active call should have participant');
  
  // Record tracks state before unrelated events
  const activeAudioStoppedBefore = activeStreamBundle.audioTrack.stopped;
  const activeVideoStoppedBefore = activeStreamBundle.videoTrack.stopped;
  
  // --- Test 1: Unrelated call:accepted with different callId ---
  await activeMockSocket.triggerServerEvent('call:accepted', {
    callId: 'call_UNRELATED_200',
    acceptedBy: 'user_C',
    from: 'user_C'
  });
  
  beginRender();
  hook = useCallManagerModule.useCallManager('call_ACTIVE_100', 'video', false);
  
  // Active call should be UNAFFECTED
  assert(hook.callStatus === 'connected', 'unrelated call:accepted must NOT change active call status');
  assert(hook.state.participants.size === 1, 'unrelated call:accepted must NOT remove active call participants');
  assert(hook.state.participants.has('user_B'), 'active call participant user_B must remain');
  assert(!hook.state.participants.has('user_C'), 'unrelated call:accepted must NOT add unrelated participant');
  assert(activeStreamBundle.audioTrack.stopped === activeAudioStoppedBefore, 'unrelated call:accepted must NOT stop active call audio track');
  assert(activeStreamBundle.videoTrack.stopped === activeVideoStoppedBefore, 'unrelated call:accepted must NOT stop active call video track');
  
  // --- Test 2: Unrelated call:ended with different callId ---
  await activeMockSocket.triggerServerEvent('call:ended', {
    callId: 'call_UNRELATED_300',
    duration: 123
  });
  
  beginRender();
  hook = useCallManagerModule.useCallManager('call_ACTIVE_100', 'video', false);
  
  // Active call should still be UNAFFECTED
  assert(hook.callStatus === 'connected', 'unrelated call:ended must NOT change active call status');
  assert(hook.state.participants.size === 1, 'unrelated call:ended must NOT remove active call participants');
  assert(hook.state.participants.has('user_B'), 'active call participant user_B must remain');
  assert(activeStreamBundle.audioTrack.stopped === activeAudioStoppedBefore, 'unrelated call:ended must NOT stop active call audio track');
  assert(activeStreamBundle.videoTrack.stopped === activeVideoStoppedBefore, 'unrelated call:ended must NOT stop active call video track');
  
  // --- Test 3: Unrelated voice channel events (isVoiceChannel isolation) ---
  // Create a SEPARATE hook instance for a voice channel
  resetTestEnv();
  const vcStreamBundle = nextMockStreamBundle;
  axiosPostHandler = async () => ({ data: { data: { _id: 'vc_room_A' } } });
  
  try {
    beginRender();
    const vcHook = useCallManagerModule.useCallManager('vc_room_A', 'audio', true);
    runEffects();

    await activeMockSocket.triggerServerEvent('voice:joined', {
      channelId: 'vc_room_A',
      participants: [],
      connectedUsers: []
    });
    beginRender();
    let vcHookState = useCallManagerModule.useCallManager('vc_room_A', 'audio', true);

    assert(vcHookState.callStatus === 'connected', 'voice channel should be connected');

    // Trigger voice channel ended for DIFFERENT channel
    await activeMockSocket.triggerServerEvent('channel:ended', {
      channelId: 'vc_room_UNRELATED_B',
      duration: 0
    });

    beginRender();
    vcHookState = useCallManagerModule.useCallManager('vc_room_A', 'audio', true);

    // Voice channel A should be UNAFFECTED
    assert(vcHookState.callStatus === 'connected', 'unrelated channel:ended must NOT end active voice channel');
    assert(vcStreamBundle.audioTrack.stopped === false, 'unrelated channel:ended must NOT stop active voice channel audio track');
  } finally {
    resetHookHarness();
  }
}

async function test13_VoiceChannelCrossChannelParticipantIsolation() {
  resetHookHarness();
  try {
    beginRender();
    let vcState = useCallManagerModule.useCallManager('vc_room_A', 'audio', true);
    runEffects();

    // Unrelated channel events must be ignored
    await activeMockSocket.triggerServerEvent('voice:user-joined', {
      channelId: 'vc_room_UNRELATED_B',
      userId: 'intruder_1',
      userName: 'Intruder',
      role: 'speaker',
    });
    await activeMockSocket.triggerServerEvent('voice:joined', {
      channelId: 'vc_room_UNRELATED_B',
      participants: [{ userId: 'intruder_2', userName: 'Intruder2', role: 'speaker' }],
    });
    await activeMockSocket.triggerServerEvent('voice:role-updated', {
      channelId: 'vc_room_UNRELATED_B',
      userId: 'intruder_3',
      newRole: 'moderator',
    });

    // Matching channel user joins, then unrelated mute/leave must NOT affect them
    await activeMockSocket.triggerServerEvent('voice:user-joined', {
      channelId: 'vc_room_A',
      userId: 'valid_peer',
      userName: 'Valid Peer',
      role: 'speaker',
    });
    await activeMockSocket.triggerServerEvent('voice:user-muted', {
      channelId: 'vc_room_UNRELATED_B',
      userId: 'valid_peer',
      isMuted: true,
    });
    await activeMockSocket.triggerServerEvent('voice:user-left', {
      channelId: 'vc_room_UNRELATED_B',
      userId: 'valid_peer',
    });

    beginRender();
    vcState = useCallManagerModule.useCallManager('vc_room_A', 'audio', true);
    const participants = vcState.state?.participants || vcState.callState?.participants || vcState.participants;
    assert(!participants.has('intruder_1'), 'Unrelated voice:user-joined must be ignored');
    assert(!participants.has('intruder_2'), 'Unrelated voice:joined must be ignored');
    assert(!participants.has('intruder_3'), 'Unrelated voice:role-updated must be ignored');
    assert(participants.has('valid_peer'), 'Unrelated voice:user-left must NOT remove matching channel peer');
    assert(participants.get('valid_peer')?.isMuted === false, 'Unrelated voice:user-muted must NOT mute matching channel peer');
  } finally {
    resetHookHarness();
  }
}

async function main() {
  const tests: Array<{ name: string; fn: () => Promise<void> }> = [
    { name: '1. isStrictCallMatch: matching callId', fn: test1_IsStrictCallMatch_MatchingCallId },
    { name: '2. isStrictCallMatch: mismatched callId even from same fromUser', fn: test2_IsStrictCallMatch_MismatchedCallIdEvenSameUser },
    { name: '3. isStrictCallMatch: unrelated fromUser when eventCallId absent', fn: test3_IsStrictCallMatch_UnrelatedFromUserWhenEventCallIdAbsent },
    { name: '4. isStrictCallMatch: missing both eventCallId and fromUser', fn: test4_IsStrictCallMatch_MissingBothEventCallIdAndFromUser },
    { name: '5. isStrictCallMatch: isVoiceChannel matching & mismatched channelId', fn: test5_IsStrictCallMatch_VoiceChannelMatchingAndMismatchedChannelId },
    { name: '6. cleanup() closes peerConnections, stops tracks, clears iceCandidateQueue', fn: test6_CleanupClosesPCsStopsTracksAndClearsIceQueue },
    { name: '7. spatial:move-made listener removed on STANDARD voice channel cleanup', fn: test7_SpatialMoveMadeListenerRemovedOnStandardVoiceChannelCleanup },
    { name: '8. call:cancelled & call:ended reason: "declined" handling & isolation', fn: test8_CallCancelledAndDeclinedHandlingWithIsolation },
    { name: '9. handleCallAccepted ignores mismatched callId, accepts matching callId', fn: test9_HandleCallAccepted_IgnoresMismatchedCallId },
    { name: '10. cleanup() stops local & remote tracks, clears participants safely', fn: test10_Cleanup_StopsLocalAndRemoteTracks_ClearsParticipantsSafely },
    { name: '11. cleanup() handles absent/partial streams without throwing', fn: test11_Cleanup_HandlesAbsentOrPartialStreamsWithoutThrowing },
    { name: '12. unrelated call:accepted/call:ended/voice events do not affect active call', fn: test12_UnrelatedCallAcceptedAndCallEnded_DoNotAffectActiveCall },
    { name: '13. voice channel cross-channel participant/mute/leave isolation', fn: test13_VoiceChannelCrossChannelParticipantIsolation }
  ];

  console.log('--- Running ASTRA P0-CALL Isolation & Cleanup Test Suite ---');
  let passed = 0;

  for (const t of tests) {
    try {
      await t.fn();
    } finally {
      resetHookHarness();
    }
    passed++;
    console.log(`  PASS: ${t.name}`);
  }

  console.log(`\nALL ${passed}/${tests.length} P0-CALL ISOLATION TESTS PASSED.\n`);
}

main().catch((err) => {
  console.error('P0-CALL test suite failed:', err);
  process.exit(1);
});
