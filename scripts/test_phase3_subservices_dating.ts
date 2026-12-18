import assert from 'node:assert/strict';
import Module from 'node:module';

// Mock React Native, Expo, and Redux UI modules for Node/tsx execution
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android', select: (obj: any) => obj.android ?? obj.default },
      Dimensions: { get: () => ({ width: 400, height: 800 }) },
      StyleSheet: { create: (s: any) => s },
      Alert: { alert: () => {} },
      NativeModules: {},
      NativeEventEmitter: class { addListener() { return { remove() {} }; } },
      View: 'View',
      Text: 'Text',
      TouchableOpacity: 'TouchableOpacity',
      FlatList: 'FlatList',
      Modal: 'Modal',
      TextInput: 'TextInput',
      ActivityIndicator: 'ActivityIndicator',
      RefreshControl: 'RefreshControl',
      Switch: 'Switch',
      ScrollView: 'ScrollView',
      Image: 'Image',
    };
  }
  if (request === 'expo-location') {
    return {
      Accuracy: { Balanced: 3 },
      getForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      getCurrentPositionAsync: async () => ({ coords: { latitude: 28.6139, longitude: 77.209 } }),
    };
  }
  if (request === 'expo-router') {
    return { useRouter: () => ({ push: () => {}, back: () => {}, replace: () => {} }) };
  }
  if (request === '@expo/vector-icons') {
    return { MaterialIcons: 'MaterialIcons' };
  }
  if (request === 'react-redux') {
    return { useDispatch: () => () => {}, useSelector: () => ({}) };
  }
  if (request === 'expo-constants') {
    return { default: { expoConfig: {} } };
  }
  if (request === 'expo-device') {
    return { isDevice: true };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return {
      default: { getItem: async () => null, setItem: async () => {} },
      getItem: async () => null,
      setItem: async () => {},
    };
  }
  if (request === 'expo-task-manager') {
    return { defineTask: () => {}, isTaskRegisteredAsync: async () => false };
  }
  if (request === "react-native-reanimated") {
    return {
      default: { View: "AnimatedView", Text: "AnimatedText" },
      useSharedValue: (v: any) => ({ value: v }),
      useAnimatedStyle: () => ({}),
      withSpring: (v: any) => v,
      withTiming: (v: any) => v,
      runOnJS: (fn: any) => fn,
    };
  }
  if (request === "react-native-gesture-handler") {
    return { Gesture: { Pan: () => ({ enabled: () => ({ onUpdate: () => ({ onEnd: () => ({}) }) }) }) }, GestureDetector: "GestureDetector" };
  }
  if (request === "expo-notifications") {
    return { scheduleNotificationAsync: async () => {}, setNotificationHandler: () => {} };
  }
  if (request === "@react-native-community/netinfo") {
    return { default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: true }) } };
  }
  if (request === "react-native-safe-area-context") {
    return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaProvider: "SafeAreaProvider" };
  }
  if (request === "expo-linear-gradient") {
    return { LinearGradient: "LinearGradient" };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const { getEventDisplayMeta } = require('../app/(tabs)/location/events');
const { validateGeofenceInput } = require('../app/(tabs)/location/geofences');
const { filterHistoryByTimeframe } = require('../app/(tabs)/location/history');
const { resolveOtherMatchProfile } = require('../app/(tabs)/dating/matches');
const { validateDatingCreatePayload } = require('../app/dating/create');
const { normalizeFeedPayload, normalizeMatchesPayload } = require('../src/features/dating/datingSlice');

function runTests() {
  // 1. Events host & attendee count normalization
  const evMeta1 = getEventDisplayMeta({ organizer: { displayName: 'Aarav' }, attendeeCount: 14 });
  assert.deepEqual(evMeta1, { hostName: 'Aarav', attendeeCount: 14 });
  const evMeta2 = getEventDisplayMeta({ host: { name: 'Maya' }, attendees: ['u1', 'u2', 'u3'] });
  assert.deepEqual(evMeta2, { hostName: 'Maya', attendeeCount: 3 });
  console.log('✓ Test 1: Event organizer & attendee count normalization works');

  // 2. Geofence input validation
  assert.equal(validateGeofenceInput({ name: '  ', radius: 250, latitude: 28.6, longitude: 77.2 }).valid, false);
  assert.equal(validateGeofenceInput({ name: 'Home', radius: 250, latitude: 120, longitude: 77.2 }).valid, false);
  const validGeo = validateGeofenceInput({ name: ' Office ', radius: 99999, latitude: '28.6139', longitude: '77.2090' });
  assert.equal(validGeo.valid, true);
  assert.equal(validGeo.normalized?.name, 'Office');
  assert.equal(validGeo.normalized?.radius, 5000);
  console.log('✓ Test 2: Geofence coordinate & radius validation works');

  // 3. History timeframe filtering
  const now = new Date('2026-12-18T12:00:00Z').getTime();
  const sampleHistory = [
    { id: '1', createdAt: new Date(now - 2 * 3600 * 1000).toISOString() }, // 2h ago
    { id: '2', createdAt: new Date(now - 3 * 86400 * 1000).toISOString() }, // 3d ago
    { id: '3', createdAt: new Date(now - 20 * 86400 * 1000).toISOString() }, // 20d ago
    { id: '4', createdAt: new Date(now - 45 * 86400 * 1000).toISOString() }, // 45d ago
  ];
  assert.equal(filterHistoryByTimeframe(sampleHistory, 'today', now).length, 1);
  assert.equal(filterHistoryByTimeframe(sampleHistory, '7d', now).length, 2);
  assert.equal(filterHistoryByTimeframe(sampleHistory, '30d', now).length, 3);
  assert.equal(filterHistoryByTimeframe(sampleHistory, 'all', now).length, 4);
  console.log('✓ Test 3: History timeframe filters (today / 7d / 30d / all) work');

  // 4. Matches other-profile resolution (never shows self when currentUserId provided)
  const match = {
    _id: 'm1',
    matchedAt: '2026-12-18T10:00:00Z',
    datingProfiles: [
      { _id: 'dp-me', user: 'u-me', displayName: 'Self User' },
      { _id: 'dp-other', user: 'u-other', displayName: 'Priya' },
    ],
  };
  const resolved = resolveOtherMatchProfile(match, 'u-me');
  assert.equal(resolved?.displayName, 'Priya');
  console.log('✓ Test 4: resolveOtherMatchProfile picks the other user instead of datingProfiles[0]');

  // 5. Dating create validation
  assert.equal(validateDatingCreatePayload({ displayName: 'A', age: '25', gender: 'male' }).valid, false);
  assert.equal(validateDatingCreatePayload({ displayName: 'Riya', age: '16', gender: 'female' }).valid, false);
  const validDating = validateDatingCreatePayload({
    displayName: 'Riya',
    age: '26',
    gender: 'Female',
    bio: 'Coffee lover',
    interests: 'Music, Travel, ',
  });
  assert.equal(validDating.valid, true);
  assert.equal(validDating.payload?.gender, 'female');
  assert.deepEqual(validDating.payload?.interests, ['Music', 'Travel']);
  console.log('✓ Test 5: Dating profile creation validation normalizes gender and interests');

  // 6. Dating slice payload normalizers
  assert.equal(normalizeFeedPayload({ data: [{ _id: '1' }] }).length, 1);
  assert.equal(normalizeFeedPayload({ profiles: [{ _id: '1' }, { _id: '2' }] }).length, 2);
  assert.equal(normalizeMatchesPayload({ data: [{ _id: 'm1' }] }).length, 1);
  assert.equal(normalizeMatchesPayload({ data: { matches: [{ _id: 'm1' }, { _id: 'm2' }] } }).length, 2);
  console.log('✓ Test 6: Dating slice normalizers handle array and nested shapes');

  console.log('\nALL PHASE 3 SUB-SERVICES & DATING TESTS PASSED: 6/6');
}

runTests();
