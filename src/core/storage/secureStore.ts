import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export async function setSecureItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
      return;
    }
    await AsyncStorage.setItem(key, value);
  } catch (error) {
    console.error(`[SecureStore/AsyncStorage] Error setting key "${key}":`, error);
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
    return await AsyncStorage.getItem(key);
  } catch (error) {
    console.error(`[SecureStore/AsyncStorage] Error getting key "${key}":`, error);
    return null;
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
    await AsyncStorage.removeItem(key);
  } catch (error) {
    console.error(`[SecureStore/AsyncStorage] Error removing key "${key}":`, error);
  }
}
