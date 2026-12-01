import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { Provider, useDispatch } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { store, persistor } from '../src/store';
import { registerSocketEventBus } from '../src/core/socket/socketEventBus';
import { StatusBar } from 'expo-status-bar';
import { getSecureItem } from '../src/core/storage/secureStore';
import { setCredentials, logout, setAuthHydrated } from '../src/features/auth/authSlice';
import { socketClient } from '../src/core/socket/socketClient';
import { API_BASE_URL, ENDPOINTS } from '../src/core/api/endpoints';
import { axiosClient, performCoordinatedLogout } from '../src/core/api/axiosClient';
import { AlertProvider } from '../src/context/AlertContext';
import { ToastProvider } from '../src/context/ToastContext';

import IncomingCallModal from '../src/components/chat/IncomingCallModal';

import { initDatabase } from '../src/core/storage/database';
import { initFileSystem } from '../src/core/storage/fileManager';

function AppInitializer() {
  const dispatch = useDispatch();
  const router = useRouter();

  useEffect(() => {
    // Initialize Phase 1 local storage engine
    initDatabase();
    initFileSystem();

    // Auto-restore session from SecureStore on refresh
    async function restoreSession() {
      try {
        const token = await getSecureItem('accessToken');
        if (token) {
          try {
            // Validate token with backend using axiosClient
            const res = await axiosClient.get(ENDPOINTS.AUTH.ME);
            const data = res.data;
            const user = data.user || data.data?.user || data.data;
            const activeToken = (await getSecureItem('accessToken')) || token;

            store.dispatch(
              setCredentials({
                user,
                token: activeToken,
              })
            );
            socketClient.connect(activeToken);
            registerSocketEventBus(store);
          } catch (err: any) {
            if (err.response?.status === 401 || err.response?.status === 403) {
              console.log('[AppInitializer] Session expired (401/403), clearing credentials');
              await performCoordinatedLogout(() => store.dispatch(logout()));
              router.replace('/(auth)/login' as any);
            } else {
              console.warn('[AppInitializer] Network error during session restore, preserving token:', err.message);
              const cachedUser = store.getState().auth.user;
              if (cachedUser) {
                store.dispatch(setCredentials({ user: cachedUser, token }));
              }
            }
          }
        } else {
          store.dispatch(logout());
          router.replace('/(auth)/login' as any);
        }
      } finally {
        store.dispatch(setAuthHydrated(true));
      }
    }
    restoreSession();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <IncomingCallModal />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(auth)/register" />
        <Stack.Screen name="(auth)/otp-verify" />
        <Stack.Screen name="(auth)/biometric-unlock" />
        <Stack.Screen name="call/[id]" options={{ presentation: 'fullScreenModal' }} />
      </Stack>
    </>
  );
}

import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Provider store={store}>
        <PersistGate loading={null} persistor={persistor}>
          <ToastProvider>
            <AlertProvider>
              <AppInitializer />
            </AlertProvider>
          </ToastProvider>
        </PersistGate>
      </Provider>
    </GestureHandlerRootView>
  );
}
