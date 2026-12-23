import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';

// Mock RN/Expo modules before importing app source files
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android', select: (obj: any) => obj.android ?? obj.default },
      StyleSheet: { create: (s: any) => s },
      Alert: { alert: () => {} },
      View: 'View',
      Text: 'Text',
      TextInput: 'TextInput',
      TouchableOpacity: 'TouchableOpacity',
      KeyboardAvoidingView: 'KeyboardAvoidingView',
      ScrollView: 'ScrollView',
      ActivityIndicator: 'ActivityIndicator',
      Image: 'Image',
    };
  }
  if (request === 'expo-router') {
    return { useRouter: () => ({ push: () => {}, replace: () => {} }), useLocalSearchParams: () => ({}) };
  }
  if (request === '@expo/vector-icons') {
    return { MaterialIcons: 'MaterialIcons' };
  }
  if (request === 'react-native-svg') {
    return { default: 'Svg', Path: 'Path' };
  }
  if (request === 'expo-linking') {
    return { openURL: async () => {} };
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
  if (request === 'expo-secure-store') {
    return { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return {
      default: { getItem: async () => null, setItem: async () => {} },
      getItem: async () => null,
      setItem: async () => {},
    };
  }
  if (request === 'react-native-reanimated') {
    return {
      default: { View: 'AnimatedView' },
      useSharedValue: (v: any) => ({ value: v }),
      useAnimatedStyle: () => ({}),
      withSpring: (v: any) => v,
      withTiming: (v: any) => v,
      runOnJS: (fn: any) => fn,
    };
  }
  if (request === 'react-native-safe-area-context') {
    return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  }
  if (request === 'expo-sqlite') {
    return { openDatabaseSync: () => ({ execSync: () => {}, runSync: () => {}, getAllSync: () => [] }) };
  }
  if (request === '@react-native-community/netinfo') {
    return { default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: true }) } };
  }
  if (request === "expo-blur") {
    return { BlurView: "BlurView" };
  }
  if (request === "expo-linear-gradient") {
    return { LinearGradient: "LinearGradient" };
  }
  if (request === "expo-web-browser") {
    return { maybeCompleteAuthSession: () => {}, openAuthSessionAsync: async () => ({ type: "cancel" }) };
  }
  if (request === "expo-notifications") {
    return {
      scheduleNotificationAsync: async () => 'notif-id',
      AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
    };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const { validateRegistrationForm } = require('../app/(auth)/register');
const { bindTrackedBusHandler, detachTrackedBusHandlers } = require('../src/core/socket/socketEventBus');

function runTests() {
  // 1. Registration form validation
  const base = {
    name: 'Aarav Singh',
    handle: 'aarav_s',
    email: 'aarav@example.com',
    password: 'Password123!',
    confirmPassword: 'Password123!',
  };
  assert.equal(validateRegistrationForm({ ...base, name: 'A' }, true).valid, false);
  assert.equal(validateRegistrationForm({ ...base, handle: 'ab' }, true).valid, false);
  assert.equal(validateRegistrationForm({ ...base, email: 'bad-email' }, true).valid, false);
  assert.equal(validateRegistrationForm({ ...base, password: '123', confirmPassword: '123' }, true).valid, false);
  assert.equal(validateRegistrationForm({ ...base, confirmPassword: 'wrong' }, true).valid, false);
  assert.equal(validateRegistrationForm(base, false).valid, false);
  assert.equal(validateRegistrationForm(base, true).valid, true);
  console.log('✓ Test 1: Registration validation enforces name, handle, email, password, confirm, and terms');

  // 2. SocketEventBus tracked detach preserves external listeners
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  const fakeSocket = {
    on(ev: string, fn: (...args: any[]) => void) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(fn);
    },
    off(ev: string, fn?: (...args: any[]) => void) {
      if (!fn) {
        listeners.delete(ev);
      } else {
        listeners.get(ev)?.delete(fn);
      }
    },
  };
  const externalCallAccepted = () => {};
  fakeSocket.on('call:accepted', externalCallAccepted);

  const registry = new WeakMap<object, Array<[string, (...args: any[]) => void]>>();
  const busHandler1 = () => {};
  bindTrackedBusHandler(fakeSocket, registry, 'call:accepted', busHandler1);
  assert.equal(listeners.get('call:accepted')?.size, 2);

  detachTrackedBusHandlers(fakeSocket, registry);
  assert.equal(listeners.get('call:accepted')?.has(externalCallAccepted), true, 'External call:accepted listener must survive bus detach');
  assert.equal(listeners.get('call:accepted')?.has(busHandler1), false, 'Prior bus handler must be detached');
  console.log('✓ Test 2: SocketEventBus detaches only its own handlers and preserves external listeners');

  // 3. Static safety checks on Phase 4 fixes
  const root = path.resolve(__dirname, '..');
  const regSrc = fs.readFileSync(path.join(root, 'app/(auth)/register.tsx'), 'utf8');
  assert.ok(!regSrc.includes('personaa'), 'DiceBear personaa typo must be fixed');

  const googleSrc = fs.readFileSync(path.join(root, 'src/components/auth/GoogleAuthButton.tsx'), 'utf8');
  assert.ok(googleSrc.includes('if (!__DEV__)'), 'GoogleAuthButton test fallback must be gated behind __DEV__');

  const homeSrc = fs.readFileSync(path.join(root, 'app/(tabs)/index.tsx'), 'utf8');
  assert.ok(!homeSrc.includes('/tabs/profile/'), 'Home must not use broken /tabs/profile/ route');
  assert.ok(homeSrc.includes('/(tabs)/profile/'), 'Home must route to /(tabs)/profile/');

  const modalSrc = fs.readFileSync(path.join(root, 'src/components/chat/IncomingCallModal.tsx'), 'utf8');
  assert.ok(!modalSrc.includes("socket?.emit('call:accept'"), 'IncomingCallModal must not emit early duplicate call:accept');
  assert.ok(modalSrc.includes('socketClient.onSocketChange'), 'IncomingCallModal must bind via onSocketChange');

  const callSrc = fs.readFileSync(path.join(root, 'src/hooks/useCallManager.ts'), 'utf8');
  assert.ok(callSrc.includes('existing?.hasVideo ||'), 'useCallManager ontrack must preserve existing hasVideo flag');
  assert.ok(callSrc.includes('existing?.hasAudio ||'), 'useCallManager ontrack must preserve existing hasAudio flag');
  console.log('✓ Test 3: Auth, Home, Profile, IncomingCallModal, and WebRTC ontrack guards verified');

  console.log('\nALL PHASE 4 CORE APP & WEBRTC TESTS PASSED: 3/3');
}

runTests();
