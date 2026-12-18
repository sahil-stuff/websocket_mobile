import assert from 'node:assert/strict';
import Module from 'node:module';

// Mock React Native & Expo modules before importing RN-dependent source files under Node/tsx
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android', select: (obj: any) => obj.android ?? obj.default },
      Linking: { canOpenURL: async () => true, openURL: async () => {} },
      StyleSheet: { create: (s: any) => s },
      View: 'View',
      Text: 'Text',
      TouchableOpacity: 'TouchableOpacity',
    };
  }
  if (request === 'expo-location') {
    return {
      Accuracy: { Balanced: 3 },
      requestForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      getCurrentPositionAsync: async () => null,
      watchPositionAsync: async () => ({ remove: () => {} }),
      watchHeadingAsync: async () => ({ remove: () => {} }),
    };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return {
      default: {
        getItem: async () => null,
        setItem: async () => {},
      },
      getItem: async () => null,
      setItem: async () => {},
    };
  }
  if (request === '@expo/vector-icons') {
    return { MaterialIcons: 'MaterialIcons' };
  }
  if (request === 'expo-constants') {
    return { default: { expoConfig: {} } };
  }
  if (request === 'expo-device') {
    return { isDevice: true };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const { shouldBroadcastLocation, convertSpeedMsToKmh } = require('../src/hooks/map/useMapState');
const { buildExternalNavigationUrls } = require('../src/utils/navigationHelper');
const { getDatingPinPrivacy } = require('../src/components/map/QuickDetailDrawer');

function runTests() {
  // 1. Fail-closed privacy helper
  assert.equal(shouldBroadcastLocation(null), false, 'null privacy must block broadcast');
  assert.equal(shouldBroadcastLocation({ loaded: false, ghostMode: false, visibility: 'friends', shareLocation: true }), false, 'unloaded privacy must fail-closed');
  assert.equal(shouldBroadcastLocation({ loaded: true, ghostMode: true, visibility: 'everyone', shareLocation: true }), false, 'ghostMode=true must block broadcast');
  assert.equal(shouldBroadcastLocation({ loaded: true, ghostMode: false, visibility: 'nobody', shareLocation: true }), false, 'visibility=nobody must block broadcast');
  assert.equal(shouldBroadcastLocation({ loaded: true, ghostMode: false, visibility: 'friends', shareLocation: false }), false, 'shareLocation=false must block broadcast');
  assert.equal(shouldBroadcastLocation({ loaded: true, ghostMode: false, visibility: 'friends', shareLocation: true }), true, 'loaded visible privacy must allow broadcast');
  console.log('✓ Test 1: Fail-closed privacy helper blocks broadcast for unloaded, ghostMode, nobody, and shareLocation=false');

  // 2. Speed conversion (m/s -> km/h)
  assert.equal(convertSpeedMsToKmh(null), 0, 'null speed -> 0 km/h');
  assert.equal(convertSpeedMsToKmh(undefined), 0, 'undefined speed -> 0 km/h');
  assert.equal(convertSpeedMsToKmh(-4.5), 0, 'negative speed -> 0 km/h');
  assert.equal(convertSpeedMsToKmh(NaN), 0, 'NaN speed -> 0 km/h');
  assert.equal(convertSpeedMsToKmh(10), 36, '10 m/s -> 36 km/h');
  assert.equal(convertSpeedMsToKmh(1.5), 5, '1.5 m/s -> 5 km/h');
  console.log('✓ Test 2: Speed conversion (m/s -> km/h) handles null, negative, NaN, and positive values');

  // 3. External navigation URLs (HTTPS Apple Maps + cycling dirflg)
  const iosCycle = buildExternalNavigationUrls(28.6139, 77.209, 'India Gate', 'cycling', 'ios');
  assert.ok(iosCycle.appleUrl.startsWith('https://maps.apple.com/'), 'Apple Maps must use https://');
  assert.ok(!iosCycle.appleUrl.includes('dirflg=r'), 'Cycling must never emit dirflg=r (transit)');
  assert.ok(iosCycle.appleUrl.includes('dirflg=c'), 'Cycling on Apple Maps must emit dirflg=c');
  assert.equal(iosCycle.primaryUrl, iosCycle.appleUrl, 'iOS primaryUrl should be Apple Maps');

  const androidCycle = buildExternalNavigationUrls(28.6139, 77.209, 'India Gate', 'cycling', 'android');
  assert.ok(androidCycle.googleUrl.includes('&mode=b'), 'Android cycling should use mode=b');
  assert.ok(androidCycle.webUrl.includes('travelmode=cycling'), 'Web fallback should use travelmode=cycling');
  console.log('✓ Test 3: navigationHelper uses https://maps.apple.com/ and never emits dirflg=r for cycling');

  // 4. Dating pin privacy redaction
  const datingView = getDatingPinPrivacy({
    id: 'dp-1',
    type: 'dating',
    latitude: 28.6139,
    longitude: 77.209,
    distance: 2400,
  });
  assert.equal(datingView.isDating, true);
  assert.equal(datingView.coordsText, null, 'Dating pin must redact exact lat/lng');
  assert.equal(datingView.canNavigate, false, 'Dating pin must disable Navigate CTA');
  assert.ok(datingView.approximateDistance && datingView.approximateDistance.includes('2 km'), 'Dating pin should show approximate distance');

  const placeView = getDatingPinPrivacy({
    id: 'biz-1',
    type: 'business',
    latitude: 28.6159,
    longitude: 77.21,
  });
  assert.equal(placeView.isDating, false);
  assert.equal(placeView.coordsText, '28.6159, 77.2100');
  assert.equal(placeView.canNavigate, true);
  console.log('✓ Test 4: Dating pin privacy redacts raw coordinates and disables navigation');

  console.log('\nALL LOCATION CORE PRIVACY & NAV TESTS PASSED: 4/4');
}

runTests();
