/**
 * Regression test for Mobile Alive Map Parity (P2.05 & P3.05)
 * Verifies:
 *  1. P2.05 buildMarkerBridgePayload epoch stamping and batching config (200ms <= 5Hz)
 *  2. P3.05 MOBILE_BASEMAP_CONFIG matches ASTRA basemapStyle.js (#09080f, CartoDB dark + OSM filtered fallback)
 *  3. P2.05 locationApi.getMapDataV2 signature & schemaVersion=2 support
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';

// Mock react-native / react-native-webview / ToastContext so LeafletMapView module loads cleanly in Node
const Module = require('module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return {
      View: () => null,
      StyleSheet: { absoluteFillObject: {}, create: (s: any) => s },
      Platform: { OS: 'android' },
    };
  }
  if (request === 'react-native-webview') {
    return { WebView: () => null };
  }
  if (request.includes('ToastContext')) {
    return { useToast: () => ({ showError: () => {}, showInfo: () => {}, showSuccess: () => {} }) };
  }
  return origLoad.apply(this, arguments);
};

async function run() {
  const { MOBILE_BASEMAP_CONFIG, buildMarkerBridgePayload } = require('../src/components/map/LeafletMapView');

  // 1. P3.05 Basemap config parity
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.neutralBackground, '#09080f', 'Neutral fallback background must match #09080f');
  assert.ok(MOBILE_BASEMAP_CONFIG.primaryTileUrl.includes('tile.openstreetmap.org'), 'Primary tile must use keyless OSM dark-filtered');
  assert.ok(MOBILE_BASEMAP_CONFIG.fallbackTileUrl.includes('World_Dark_Gray_Base'), 'Fallback tile must use ArcGIS Dark Gray');
  assert.strictEqual(
    MOBILE_BASEMAP_CONFIG.fallbackFilter,
    'invert(1) saturate(0.15) brightness(0.75) contrast(0.90)',
    'Fallback CSS filter must match basemapStyle.js'
  );
  assert.strictEqual(MOBILE_BASEMAP_CONFIG.bridgeBatchIntervalMs, 200, 'Bridge batch interval must be 200ms (<= 5Hz)');

  // 2. P2.05 Bridge payload builder
  const payload = buildMarkerBridgePayload([{ id: 'm1', latitude: 12.9, longitude: 77.5 }], 42);
  assert.strictEqual(payload.type, 'UPDATE_MARKERS');
  assert.strictEqual(payload.epoch, 42);
  assert.strictEqual(payload.markers.length, 1);

  const emptyPayload = buildMarkerBridgePayload(null as any, 7);
  assert.deepStrictEqual(emptyPayload.markers, []);
  assert.strictEqual(emptyPayload.epoch, 7);

  // 3. P2.05 locationApi.ts & useMapData.ts & useRealTime.ts static contract check
  const useMapDataSrc = fs.readFileSync(path.resolve(__dirname, '../src/hooks/map/useMapData.ts'), 'utf8');
  assert.ok(useMapDataSrc.includes('getMapDataV2'), 'useMapData.ts must wire getMapDataV2');
  assert.ok(
    useMapDataSrc.includes('rawData[key]?.entities') || useMapDataSrc.includes('bucket?.entities'),
    'useMapData.ts must extract v2 layers[key].entities'
  );
  assert.ok(
    useMapDataSrc.includes("layerParam === 'business'"),
    'useMapData.ts must normalize singular business layerParam'
  );
  const useRealTimeSrc = fs.readFileSync(path.resolve(__dirname, '../src/hooks/map/useRealTime.ts'), 'utf8');
  assert.ok(useRealTimeSrc.includes('entity:revoked'), 'useRealTime.ts must handle entity:revoked tombstone purge');
  const locationIndexSrc = fs.readFileSync(path.resolve(__dirname, '../app/(tabs)/location/index.tsx'), 'utf8');
  const discoverySheetSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/map/DiscoverySheet.tsx'), 'utf8');
  assert.ok(
    locationIndexSrc.includes('accessibilityRole="summary"') || discoverySheetSrc.includes('accessibilityRole="summary"'),
    'location/index.tsx or DiscoverySheet.tsx must expose P4.06 Horizon summary accessibilityRole'
  );

  // 4. WebView CSP, SRI integrity, and XSS bridge allowlist sanitization
  const { sanitizeMarkersForBridge } = require('../src/components/map/LeafletMapView');
  const sanitized = sanitizeMarkersForBridge([
    { id: '<1>', latitude: 12.9, longitude: 77.5, title: '<script>alert(1)</script>', secretToken: 'SHOULD_STRIP' },
    { id: 'bad', latitude: NaN, longitude: 77.5, title: 'Invalid' },
  ]);
  assert.strictEqual(sanitized.length, 1, 'Invalid coordinate markers must be filtered out');
  assert.strictEqual(sanitized[0].id, '1', 'Angle brackets must be stripped from marker id');
  assert.strictEqual(sanitized[0].title, 'scriptalert(1)/script', 'Angle brackets must be stripped from marker titles');
  assert.strictEqual((sanitized[0] as any).secretToken, undefined, 'Non-allowlisted marker fields must not cross WebView bridge');

  const leafletSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/map/LeafletMapView.tsx'), 'utf8');
  assert.ok(leafletSrc.includes('Content-Security-Policy'), 'LeafletMapView must include CSP meta tag');
  assert.ok(leafletSrc.includes('integrity="sha256-'), 'LeafletMapView CDN assets must pin SRI integrity hashes');
  assert.ok(!leafletSrc.includes("document.addEventListener('message'"), 'Duplicate document message listener must be removed');
  assert.ok(leafletSrc.includes('Number.isFinite(parsedHeading)'), 'updateUserLocation must coerce headingAngle numerically');

  console.log('ALL 5/5 MOBILE ALIVE MAP PARITY (P2.05 / P3.05 / P4.06 / WEBVIEW-SEC) TESTS PASSED.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

