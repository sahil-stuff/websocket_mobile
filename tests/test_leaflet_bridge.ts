/**
 * Regression Suite: LeafletMapView Bridge Sanitization, Lerp Math, & Config Bounds (Wave 2)
 *
 * Verifies:
 * 1. sanitizeMarkersForBridge strips '<' and '>', filters invalid/non-finite coords, preserves isApproximate & coarseRadiusMeters.
 * 2. buildMarkerBridgePayload returns { type: 'UPDATE_MARKERS', epoch, markers } with sanitized markers.
 * 3. haversineMeters and interpolateMarkerPosition smoothly lerp <= 30m, snap > 30m, and clamp progress to [0, 1].
 * 4. MOBILE_BASEMAP_CONFIG enforces 200ms (5Hz) batching, 350ms lerp, 30m snap threshold, and 8 max pulsing halos.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const assert = require('assert');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react') {
    return {
      default: { createElement: () => null },
      useRef: (v: any) => ({ current: v }),
      useEffect: () => {},
      useMemo: (fn: () => any) => fn(),
    };
  }
  if (request === 'react-native') {
    return { View: 'View', StyleSheet: { create: (s: any) => s } };
  }
  if (request === 'react-native-webview') {
    return { WebView: 'WebView' };
  }
  if (request.endsWith('/ToastContext') || request.endsWith('\\ToastContext')) {
    return { useToast: () => ({ showToast: () => {} }) };
  }
  return originalLoad.call(this, request, parent, isMain);
};

try {
  const {
    MOBILE_BASEMAP_CONFIG,
    sanitizeMarkersForBridge,
    buildMarkerBridgePayload,
    haversineMeters,
    interpolateMarkerPosition,
  } = require('../src/components/map/LeafletMapView');

  // Test 1: sanitizeMarkersForBridge
  const sanitized = sanitizeMarkersForBridge([
    {
      id: 'u<1>',
      latitude: 28.6139,
      longitude: 77.2090,
      title: '<script>alert(1)</script>Cafe',
      isApproximate: true,
      coarseRadiusMeters: 500,
      raw: { category: 'cafe<b>', type: 'business', name: 'Test', secretField: 'drop-me' },
    },
    { id: 'bad-1', latitude: NaN, longitude: 77.2 },
    { id: 'bad-2', latitude: '28.6', longitude: 77.2 },
    null,
  ]);
  assert.strictEqual(sanitized.length, 1, 'Must filter invalid/non-finite markers');
  assert.strictEqual(sanitized[0].id, 'u1');
  assert.strictEqual(sanitized[0].title, 'scriptalert(1)/scriptCafe');
  assert.strictEqual(sanitized[0].isApproximate, true);
  assert.strictEqual(sanitized[0].coarseRadiusMeters, 500);
  assert.strictEqual(sanitized[0].raw.secretField, undefined, 'Must strip unwhitelisted raw fields');
  console.log('✓ Test 1: sanitizeMarkersForBridge sanitizes strings, preserves privacy fields, filters invalid coords');

  // Test 2: buildMarkerBridgePayload
  const payload = buildMarkerBridgePayload(
    [{ id: 'm1', latitude: 28.6, longitude: 77.2, title: 'Event 1' }],
    42
  );
  assert.strictEqual(payload.type, 'UPDATE_MARKERS');
  assert.strictEqual(payload.epoch, 42);
  assert.strictEqual(payload.markers.length, 1);
  assert.strictEqual(payload.markers[0].id, 'm1');
  console.log('✓ Test 2: buildMarkerBridgePayload returns versioned UPDATE_MARKERS payload');

  // Test 3: haversineMeters + interpolateMarkerPosition (<=30m lerp vs >30m snap)
  const smallStep = interpolateMarkerPosition(28.6139, 77.2090, 28.6140, 77.2090, 0.5);
  assert.strictEqual(smallStep.snapped, false, 'Distance ~11m (<=30m) must interpolate smoothly');
  assert.ok(Math.abs(smallStep.latitude - 28.61395) < 1e-7);

  const clampedLow = interpolateMarkerPosition(28.6139, 77.2090, 28.6140, 77.2090, -0.5);
  assert.strictEqual(clampedLow.latitude, 28.6139);
  const clampedHigh = interpolateMarkerPosition(28.6139, 77.2090, 28.6140, 77.2090, 1.5);
  assert.strictEqual(clampedHigh.latitude, 28.6140);
  assert.strictEqual(clampedHigh.snapped, true);

  const bigJump = interpolateMarkerPosition(28.6139, 77.2090, 28.6200, 77.2090, 0.25);
  assert.strictEqual(bigJump.snapped, true, 'Distance >30m must snap immediately');
  assert.strictEqual(bigJump.latitude, 28.6200);
  assert.ok(haversineMeters(28.6139, 77.2090, 28.6140, 77.2090) < 30);
  console.log('✓ Test 3: haversineMeters and interpolateMarkerPosition handle <=30m lerp, >30m snap, and clamping');

  // Test 4: MOBILE_BASEMAP_CONFIG bounds
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.bridgeBatchIntervalMs, 200);
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.markerLerpDurationMs, 350);
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.teleportSnapMeters, 30);
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.maxPulsingHalos, 8);
  console.log('✓ Test 4: MOBILE_BASEMAP_CONFIG enforces 5Hz batch, 350ms lerp, 30m snap, 8 max halos');

  console.log('\nALL LEAFLET BRIDGE & LERP TESTS PASSED: 4/4');
} finally {
  (Module as any)._load = originalLoad;
}

export {};

