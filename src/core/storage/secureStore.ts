let Platform: any = { OS: 'ios' };
let SecureStore: any = null;
let AsyncStorage: any = null;

try {
  Platform = require('react-native').Platform;
} catch (e) {}

try {
  SecureStore = require('expo-secure-store');
} catch (e) {}

try {
  AsyncStorage = require('@react-native-async-storage/async-storage').default;
} catch (e) {}

/**
 * Production-grade Hardware KeyStore / Keychain wrapper.
 * Uses expo-secure-store on iOS/Android and localStorage on Web.
 * Never silently downgrades native credential storage to plaintext AsyncStorage.
 */
export async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    return;
  }
  if (!SecureStore || typeof SecureStore.setItemAsync !== 'function') {
    throw new Error(`[SecureStore] Native SecureStore unavailable for key "${key}"`);
  }
  await SecureStore.setItemAsync(key, value);
}

export async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    return null;
  }
  if (!SecureStore || typeof SecureStore.getItemAsync !== 'function') {
    return null;
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch (error) {
    console.warn(`[SecureStore] Failed to read key "${key}" from SecureStore:`, error);
    return null;
  }
}

export async function removeSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
    return;
  }
  try {
    if (SecureStore && typeof SecureStore.deleteItemAsync === 'function') {
      await SecureStore.deleteItemAsync(key);
    }
  } catch (error) {
    console.warn(`[SecureStore] Error removing key "${key}":`, error);
  }
  // Clean up any legacy AsyncStorage copy from older builds
  if (AsyncStorage && typeof AsyncStorage.removeItem === 'function') {
    try {
      await AsyncStorage.removeItem(key);
    } catch {}
  }
}
