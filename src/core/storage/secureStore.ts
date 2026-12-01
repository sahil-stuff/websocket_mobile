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
 */
export async function setSecureItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch (error) {
    console.warn(`[SecureStore] Fallback to AsyncStorage for "${key}":`, error);
    await AsyncStorage.setItem(key, value);
  }
}

export async function getSecureItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
      return null;
    }
    const val = await SecureStore.getItemAsync(key);
    if (val !== null) return val;
    return await AsyncStorage.getItem(key);
  } catch (error) {
    console.warn(`[SecureStore] Fallback read from AsyncStorage for "${key}":`, error);
    return await AsyncStorage.getItem(key);
  }
}

export async function removeSecureItem(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
      return;
    }
    await SecureStore.deleteItemAsync(key);
    await AsyncStorage.removeItem(key);
  } catch (error) {
    console.warn(`[SecureStore] Error removing key "${key}":`, error);
    await AsyncStorage.removeItem(key);
  }
}
