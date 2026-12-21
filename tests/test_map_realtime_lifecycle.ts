/**
 * Regression Suite: useRealTime Hook Socket Lifecycle
 *
 * Verifies:
 * 1. Mount useRealTime when socketClient.getSocket() is null, then simulate socketClient connecting sock1 (triggering onSocketChange(sock1)), and verify location:update, marker:created, and entity:revoked update markers state cleanly.
 * 2. Swap sock1 -> sock2 via onSocketChange(sock2), confirm old sock1 listeners are completely removed (size === 0), and verify sock2 events update state without duplicate listeners (also test in-place 'connect' reconnect on sock2 does not duplicate listeners).
 * 3. Unmount and verify all listeners on sock2 AND the onSocketChange subscription are removed.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const assert = require('assert');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

// --- Mocked Socket Helper ---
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
// --- Minimal React Hooks Harness for useRealTime ---
const hookSlots: any[] = [];
let hookIndex = 0;
let pendingEffects: Array<{ idx: number; create: () => void | (() => void); deps?: any[] }> = [];
const activeCleanups = new Map<number, () => void>();

const mockReact = {
  useState: function(initial) {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = typeof initial === 'function' ? initial() : initial;
    }
    const setState = function(updater) {
      hookSlots[idx] = typeof updater === 'function' ? updater(hookSlots[idx]) : updater;
    };
    return [hookSlots[idx], setState];
  },
  useRef: function(initial) {
    const idx = hookIndex++;
    if (!(idx in hookSlots)) {
      hookSlots[idx] = { current: initial };
    }
    return hookSlots[idx];
  },
  useCallback: function(fn) { return fn; },
  useEffect: function(create, deps) {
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
    const changed = !prev || !eff.deps || eff.deps.some(function(d, i) { return !Object.is(d, prev[i]); });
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
let currentMockSocket = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const socketChangeListeners = new Set<any>();
const mockSocketClient = {
  getSocket: function() { return currentMockSocket; },
  isConnected: function() { return Boolean(currentMockSocket?.connected); },
  disconnect: function() {
    if (currentMockSocket) {
      currentMockSocket.disconnect();
      currentMockSocket = null;
      socketChangeListeners.forEach(function(l) { l(null); });
    }
  },
  onSocketChange: function(listener) {
    socketChangeListeners.add(listener);
    return function() { socketChangeListeners.delete(listener); };
  },
  setMockSocket: function(next) {
    currentMockSocket = next;
    socketChangeListeners.forEach(function(l) { l(next); });
  },
};

// --- Mock setMarkers and setLoading ---
let markersState = [];
let loadingState = true;
let markersSetCalls = 0;

const mockSetMarkers = function(updater) {
  markersSetCalls++;
  markersState = typeof updater === 'function' ? updater(markersState) : updater;
};

const mockSetLoading = function(val) {
  loadingState = val;
};

// --- Intercept Module._load ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const originalLoad: any = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'react') return mockReact;
  if (request.endsWith('/core/socket/socketClient') || request.endsWith('\\core\\socket\\socketClient') || request === './socketClient' || request.endsWith('/socketClient')) {
    return { socketClient: mockSocketClient };
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function runTests() {
  // Import the real useRealTime hook after mocks are in place
  const useRealTime = require('../src/hooks/map/useRealTime').useRealTime;

  let passed = 0;
  const expectedEvents = ['location:update', 'discovery:results', 'marker:created', 'entity:revoked', 'events:nearby', 'voice-channel:created', 'friend:nearby', 'connect'];
  // Test 1: Mount useRealTime when socketClient.getSocket() is null, then simulate socketClient connecting sock1
  // Verify location:update, marker:created, and entity:revoked update markers state cleanly.
  {
    unmountHooks();
    mockSocketClient.setMockSocket(null);
    markersState = [];
    loadingState = true;
    markersSetCalls = 0;

    // Mount the hook with null socket
    renderHook(function() { return useRealTime(mockSetMarkers, mockSetLoading); });

    // Verify initial state - no socket connected yet
    assert.strictEqual(currentMockSocket, null, 'Socket should be null initially');

    // Now simulate socket connecting AFTER mount (sock1)
    const sock1 = new MockSocket('map-sock-1');
    mockSocketClient.setMockSocket(sock1);

    // Verify listeners are bound on sock1
    for (const event of expectedEvents) {
      const handlerCount = sock1.handlers.get(event)?.size ?? 0;
      assert.strictEqual(handlerCount > 0, true, 'Event ' + event + ' must be bound on sock1 after socket connects');
    }

    // Test location:update updates markers
    const initialMarker = { id: 'user-1', latitude: 10, longitude: 20, title: 'User 1' };
    markersState = [initialMarker];
    sock1.trigger('location:update', { userId: 'user-1', location: { latitude: 15, longitude: 25 } });
    assert.strictEqual(markersState[0].latitude, 15, 'location:update should update marker latitude');
    assert.strictEqual(markersState[0].longitude, 25, 'location:update should update marker longitude');

    // Test marker:created adds new marker
    const beforeMarkerCreatedCount = markersState.length;
    sock1.trigger('marker:created', { marker: { _id: 'marker-1', location: { coordinates: [-122.4, 37.7] }, title: 'New Event', type: 'event' } });
    assert.strictEqual(markersState.length, beforeMarkerCreatedCount + 1, 'marker:created should add new marker');
    assert.strictEqual(markersState[0].id, 'marker-1', 'New marker should have correct id');
    assert.strictEqual(markersState[0].latitude, 37.7, 'New marker should have correct latitude');
    assert.strictEqual(markersState[0].longitude, -122.4, 'New marker should have correct longitude');

    // Test entity:revoked removes marker
    const beforeRevokedCount = markersState.length;
    sock1.trigger('entity:revoked', { entityId: 'marker-1' });
    assert.strictEqual(markersState.length, beforeRevokedCount - 1, 'entity:revoked should remove marker');
    assert.strictEqual(markersState.find(function(m) { return m.id === 'marker-1'; }), undefined, 'Revoked marker should be removed');

    // Test discovery:results updates discoveryResults and activityFeed (via return value)
    // We can't directly access return values in this harness easily, but we can verify loading is set to false
    sock1.trigger('discovery:results', { users: [{ id: 'user-2' }, { id: 'user-3' }] });
    assert.strictEqual(loadingState, false, 'discovery:results should set loading to false');

    passed++;
    console.log('Test 1 passed: Mount with null socket, then connect sock1 - location:update, marker:created, entity:revoked work correctly');
  }
  // Test 2: Swap sock1 -> sock2 via onSocketChange(sock2)
  // Confirm old sock1 listeners are completely removed (size === 0)
  // Verify sock2 events update state without duplicate listeners
  // Also test in-place 'connect' reconnect on sock2 does not duplicate listeners
  {
    unmountHooks();
    mockSocketClient.setMockSocket(null);
    markersState = [];
    loadingState = true;
    markersSetCalls = 0;

    // Mount the hook
    renderHook(function() { return useRealTime(mockSetMarkers, mockSetLoading); });

    // Connect sock1
    const sock1 = new MockSocket('map-sock-2a');
    mockSocketClient.setMockSocket(sock1);

    // Verify sock1 has listeners
    assert.strictEqual(sock1.handlers.get('location:update')?.size ?? 0, 1, 'sock1 should have 1 location:update listener');
    assert.strictEqual(sock1.handlers.get('marker:created')?.size ?? 0, 1, 'sock1 should have 1 marker:created listener');
    assert.strictEqual(sock1.handlers.get('entity:revoked')?.size ?? 0, 1, 'sock1 should have 1 entity:revoked listener');
    assert.strictEqual(sock1.handlers.get('connect')?.size ?? 0, 1, 'sock1 should have 1 connect listener');

    // Swap to sock2 via onSocketChange
    const sock2 = new MockSocket('map-sock-2b');
    mockSocketClient.setMockSocket(sock2);

    // Verify sock1 listeners are completely removed (size === 0)
    for (const event of expectedEvents) {
      const handlerCount = sock1.handlers.get(event)?.size ?? 0;
      assert.strictEqual(handlerCount, 0, 'sock1 ' + event + ' listeners must be completely removed after swap (size === 0)');
    }

    // Verify sock2 has listeners bound (no duplicates - exactly 1 each)
    assert.strictEqual(sock2.handlers.get('location:update')?.size ?? 0, 1, 'sock2 should have exactly 1 location:update listener');
    assert.strictEqual(sock2.handlers.get('marker:created')?.size ?? 0, 1, 'sock2 should have exactly 1 marker:created listener');
    assert.strictEqual(sock2.handlers.get('entity:revoked')?.size ?? 0, 1, 'sock2 should have exactly 1 entity:revoked listener');
    assert.strictEqual(sock2.handlers.get('connect')?.size ?? 0, 1, 'sock2 should have exactly 1 connect listener');

    // Verify sock2 events update state correctly
    markersState = [{ id: 'user-2', latitude: 30, longitude: 40 }];
    sock2.trigger('location:update', { userId: 'user-2', location: { latitude: 35, longitude: 45 } });
    assert.strictEqual(markersState[0].latitude, 35, 'sock2 location:update should update marker');
    assert.strictEqual(markersState[0].longitude, 45, 'sock2 location:update should update marker');

    // Test in-place 'connect' reconnect on sock2 does not duplicate listeners
    // Trigger the 'connect' event on sock2 (simulating reconnect)
    sock2.trigger('connect');

    // After reconnect, listener counts should still be exactly 1 (no duplicates)
    assert.strictEqual(sock2.handlers.get('location:update')?.size ?? 0, 1, 'After reconnect, sock2 should still have exactly 1 location:update listener (no duplicates)');
    assert.strictEqual(sock2.handlers.get('marker:created')?.size ?? 0, 1, 'After reconnect, sock2 should still have exactly 1 marker:created listener (no duplicates)');
    assert.strictEqual(sock2.handlers.get('entity:revoked')?.size ?? 0, 1, 'After reconnect, sock2 should still have exactly 1 entity:revoked listener (no duplicates)');
    assert.strictEqual(sock2.handlers.get('connect')?.size ?? 0, 1, 'After reconnect, sock2 should still have exactly 1 connect listener (no duplicates)');

    // Verify events still work after reconnect
    sock2.trigger('marker:created', { marker: { _id: 'marker-reconnect', location: { coordinates: [-122.5, 37.8] }, title: 'Reconnect Event', type: 'event' } });
    assert.strictEqual(markersState.find(function(m) { return m.id === 'marker-reconnect'; }) !== undefined, true, 'marker:created should work after reconnect');

    passed++;
    console.log('Test 2 passed: Socket swap sock1->sock2 cleans up old listeners, binds new ones without duplicates, reconnect does not duplicate');
  }
  // Test 3: Unmount and verify all listeners on sock2 AND the onSocketChange subscription are removed
  {
    unmountHooks();
    mockSocketClient.setMockSocket(null);
    markersState = [];
    loadingState = true;
    markersSetCalls = 0;

    // Mount the hook
    renderHook(function() { return useRealTime(mockSetMarkers, mockSetLoading); });

    // Connect sock2
    const sock2 = new MockSocket('map-sock-3');
    mockSocketClient.setMockSocket(sock2);

    // Verify sock2 has listeners
    assert.strictEqual(sock2.handlers.get('location:update')?.size ?? 0, 1, 'sock2 should have 1 location:update listener before unmount');
    assert.strictEqual(sock2.handlers.get('marker:created')?.size ?? 0, 1, 'sock2 should have 1 marker:created listener before unmount');
    assert.strictEqual(sock2.handlers.get('entity:revoked')?.size ?? 0, 1, 'sock2 should have 1 entity:revoked listener before unmount');
    assert.strictEqual(sock2.handlers.get('connect')?.size ?? 0, 1, 'sock2 should have 1 connect listener before unmount');

    // Verify onSocketChange subscription exists (socketChangeListeners should have 1 listener)
    assert.strictEqual(socketChangeListeners.size, 1, 'onSocketChange subscription should be active');

    // Unmount the hook
    unmountHooks();

    // Verify all listeners on sock2 are removed (size === 0)
    for (const event of expectedEvents) {
      const handlerCount = sock2.handlers.get(event)?.size ?? 0;
      assert.strictEqual(handlerCount, 0, 'sock2 ' + event + ' listeners must be completely removed on unmount (size === 0)');
    }

    // Verify onSocketChange subscription is removed
    assert.strictEqual(socketChangeListeners.size, 0, 'onSocketChange subscription must be removed on unmount');

    passed++;
    console.log('Test 3 passed: Unmount removes all listeners on active socket and onSocketChange subscription');
  }

  console.log('\nALL MAP REALTIME LIFECYCLE TESTS PASSED: ' + passed + '/3');
}

runTests().catch(function(err) {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

export {};