import 'react-native-gesture-handler';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AppState, AppStateStatus, LogBox } from 'react-native';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { RootState, store, persistor } from '../src/store';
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
import BiometricLockOverlay from '../src/components/auth/BiometricLockOverlay';

import { initFileSystem } from '../src/core/storage/fileManager';
import { activateAccountSession } from '../src/core/auth/sessionLifecycle';
import { routeFromNotificationResponse } from '../src/hooks/usePushNotifications';

function AppInitializer() {
  const dispatch = useDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);

  const [isAppLocked, setIsAppLocked] = useState(false);
  const [isIncomingCallRinging, setIsIncomingCallRinging] = useState(false);
  const biometricEnabledRef = useRef(false);
  const biometricAutoLockMsRef = useRef(0);
  const backgroundedAtRef = useRef<number | null>(null);

  const syncBiometricPreferences = useCallback(async () => {
    try {
      const [bioEnabled, autoLockStr] = await Promise.all([
        getSecureItem('biometricEnabled'),
        getSecureItem('biometricAutoLockMs'),
      ]);
      biometricEnabledRef.current = bioEnabled === 'true';
      const parsedMs = Number(autoLockStr);
      biometricAutoLockMsRef.current = Number.isFinite(parsedMs) && parsedMs >= 0 ? parsedMs : 0;
      return biometricEnabledRef.current;
    } catch {
      return false;
    }
  }, []);

  // Re-read biometric preferences whenever the user navigates (e.g. toggling in Settings)
  useEffect(() => {
    syncBiometricPreferences();
  }, [pathname, syncBiometricPreferences]);

  // Clear lock state when user logs out / becomes unauthenticated
  useEffect(() => {
    if (!isAuthenticated) {
      setIsAppLocked(false);
    }
  }, [isAuthenticated]);

  // Track incoming call ringing state so lock overlay bypasses active/ringing calls
  useEffect(() => {
    const onCallIncoming = () => setIsIncomingCallRinging(true);
    const onCallCleared = () => setIsIncomingCallRinging(false);

    return socketClient.onSocketChange((nextSocket) => {
      if (!nextSocket) return;
      nextSocket.on('call:incoming', onCallIncoming);
      nextSocket.on('group:call:incoming', onCallIncoming);
      nextSocket.on('call:ended', onCallCleared);
      nextSocket.on('call:cancelled', onCallCleared);
      nextSocket.on('group:call:ended', onCallCleared);
      nextSocket.on('group:call:ring-cancelled', onCallCleared);
      return () => {
        nextSocket.off('call:incoming', onCallIncoming);
        nextSocket.off('group:call:incoming', onCallIncoming);
        nextSocket.off('call:ended', onCallCleared);
        nextSocket.off('call:cancelled', onCallCleared);
        nextSocket.off('group:call:ended', onCallCleared);
        nextSocket.off('group:call:ring-cancelled', onCallCleared);
      };
    });
  }, []);

  // Lock on background -> active transitions after biometricAutoLockMs
  useEffect(() => {
    const handleAppStateChange = async (nextState: AppStateStatus) => {
      if (nextState === 'background') {
        backgroundedAtRef.current = Date.now();
        return;
      }

      if (nextState === 'active') {
        const enabled = await syncBiometricPreferences();
        const backgroundedAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;

        if (!enabled || backgroundedAt === null) return;

        const elapsed = Date.now() - backgroundedAt;
        if (elapsed >= biometricAutoLockMsRef.current) {
          const token = await getSecureItem('accessToken');
          if (token && store.getState().auth.isAuthenticated) {
            setIsAppLocked(true);
          }
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, [syncBiometricPreferences]);

  useEffect(() => {
    // Initialize non-account filesystem base directories
    initFileSystem();

    const notificationResponseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      routeFromNotificationResponse(response, router);
    });

    // Auto-restore session from SecureStore on refresh
    async function restoreSession() {
      let sessionActivated = false;
      try {
        // Respect rememberSession preference on cold start
        const rememberSession = await getSecureItem('rememberSession');
        if (rememberSession === 'false') {
          console.log('[AppInitializer] rememberSession is false; clearing session and routing to login');
          await performCoordinatedLogout(() => store.dispatch(logout()));
          router.replace('/(auth)/login' as any);
          return;
        }
        const token = await getSecureItem('accessToken');
        if (token) {
          const bioEnabledOnLaunch = await syncBiometricPreferences();
          if (bioEnabledOnLaunch) {
            setIsAppLocked(true);
          }
          let user: any = null;
          let activeToken = token;
          let networkError: any = null;

          try {
            // Validate token with backend using axiosClient
            const res = await axiosClient.get(ENDPOINTS.AUTH.ME);
            const data = res.data;
            user = data.user || data.data?.user || data.data;
            activeToken = (await getSecureItem('accessToken')) || token;
          } catch (err: any) {
            if (err.response?.status === 401 || err.response?.status === 403) {
              console.log('[AppInitializer] Session expired (401/403), clearing credentials');
              await performCoordinatedLogout(() => store.dispatch(logout()));
              router.replace('/(auth)/login' as any);
              return;
            }
            networkError = err;
          }

          if (!networkError) {
            try {
              await activateAccountSession(user, activeToken, store.dispatch);
              socketClient.connect(activeToken);
              registerSocketEventBus(store);
              sessionActivated = true;
            } catch (activationErr) {
              console.error('[AppInitializer] Account session activation failed, logging out:', activationErr);
              await performCoordinatedLogout(() => store.dispatch(logout()));
              router.replace('/(auth)/login' as any);
            }
          } else {
            const stillHasToken = await getSecureItem('accessToken');
            const cachedUser = store.getState().auth.user;
            if (stillHasToken && cachedUser) {
              console.warn('[AppInitializer] Network error during session restore, preserving token:', networkError.message);
              try {
                await activateAccountSession(cachedUser, stillHasToken, store.dispatch);
                socketClient.connect(stillHasToken);
                registerSocketEventBus(store);
                sessionActivated = true;
              } catch (dbErr) {
                console.error('[AppInitializer] Offline account DB activation failed:', dbErr);
              }
            } else {
              await performCoordinatedLogout(() => store.dispatch(logout()));
              router.replace('/(auth)/login' as any);
            }
          }
        } else {
          await performCoordinatedLogout(() => store.dispatch(logout()));
          router.replace('/(auth)/login' as any);
        }
      } finally {
        store.dispatch(setAuthHydrated(true));
        if (sessionActivated) {
          try {
            const lastResponse = await Notifications.getLastNotificationResponseAsync();
            routeFromNotificationResponse(lastResponse, router);
          } catch {}
        }
        if (__DEV__) {
          try {
            const Linking = require('expo-linking');
            const initialUrl: string | null = await Linking.getInitialURL();
            if (initialUrl && initialUrl.includes('p1-data-verify')) {
              router.replace('/p1-data-verify' as any);
            }
          } catch {}
        }
      }
    }
    restoreSession();

    return () => {
      notificationResponseSub.remove();
    };
  }, []);

  const isCallRouteActive =
    Boolean(pathname?.includes('/call/')) ||
    Boolean(segments?.some((seg) => seg === 'call'));
  const isAuthRoute =
    segments?.[0] === '(auth)' ||
    Boolean(pathname?.includes('/login')) ||
    Boolean(pathname?.includes('/register')) ||
    Boolean(pathname?.includes('/otp-verify'));
  const shouldShowBiometricLock =
    isAppLocked &&
    isAuthenticated &&
    !isAuthRoute &&
    !isCallRouteActive &&
    !isIncomingCallRinging;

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
      <BiometricLockOverlay
        visible={shouldShowBiometricLock}
        onUnlock={() => setIsAppLocked(false)}
      />
    </>
  );
}

import { GestureHandlerRootView } from 'react-native-gesture-handler';

if (__DEV__) {
  LogBox.ignoreLogs([
    '[FastEndpointProbe]',
    '[usePushNotifications]',
    'Cannot connect to Metro',
  ]);
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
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
    </SafeAreaProvider>
  );
}
