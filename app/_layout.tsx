import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { Provider, useDispatch } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { store, persistor } from '../src/store';
import { registerSocketEventBus } from '../src/core/socket/socketEventBus';
import { StatusBar } from 'expo-status-bar';
import { getSecureItem, removeSecureItem } from '../src/core/storage/secureStore';
import { setCredentials, logout } from '../src/features/auth/authSlice';
import { socketClient } from '../src/core/socket/socketClient';
import { API_BASE_URL, ENDPOINTS } from '../src/core/api/endpoints';
import { AlertProvider } from '../src/context/AlertContext';

function AppInitializer() {
  const dispatch = useDispatch();
  const router = useRouter();

  useEffect(() => {
    // Auto-restore session from SecureStore on refresh
    async function restoreSession() {
      const token = await getSecureItem('accessToken');
      if (token) {
        try {
          // Validate token with backend
          const res = await fetch(`${API_BASE_URL}${ENDPOINTS.AUTH.ME}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          
          if (!res.ok) throw new Error('Invalid token');
          
          const data = await res.json();
          const user = data.user || data.data?.user;
          
          store.dispatch(
            setCredentials({
              user,
              token,
            })
          );
          socketClient.connect(token);
          registerSocketEventBus(store);
        } catch (err) {
          // Token is invalid or expired (like our old dummy token!)
          console.log('Session expired, clearing token');
          await removeSecureItem('accessToken');
          store.dispatch(logout());
          router.replace('/(auth)/login' as any);
        }
      } else {
        router.replace('/(auth)/login' as any);
      }
    }
    restoreSession();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(auth)/login" />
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
          <AlertProvider>
            <AppInitializer />
          </AlertProvider>
        </PersistGate>
      </Provider>
    </GestureHandlerRootView>
  );
}
