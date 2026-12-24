import { useEffect } from 'react';
import { Platform, PermissionsAndroid } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

try {
  if (Notifications && typeof Notifications.setNotificationHandler === 'function') {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }
} catch (err) {
  console.log('Notification handler init skipped:', err);
}

let lastHandledNotificationId: string | null = null;

export function routeFromNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
  router: { push: (href: any) => void }
): void {
  if (!response) return;
  const reqId = response.notification?.request?.identifier;
  if (reqId && lastHandledNotificationId === reqId) return;
  if (reqId) lastHandledNotificationId = reqId;

  const data = (response.notification?.request?.content?.data || {}) as Record<string, any>;
  if (!data || !data.type) return;

  if (data.type === 'call' && data.callId) {
    const callType = data.callType || 'audio';
    const callerId = data.callerId || '';
    const chatName = encodeURIComponent(data.callerName || 'Caller');
    router.push(`/call/${data.callId}?type=${callType}&mode=accept&callerId=${callerId}&chatName=${chatName}` as any);
  } else if (data.type === 'group_call' && data.groupId) {
    const callType = data.callType || 'audio';
    const callId = data.callId || '';
    router.push(`/(tabs)/chats/groups/call/${data.groupId}?mode=accept&callId=${callId}&type=${callType}` as any);
  } else if (data.type === 'message' && data.chatId) {
    router.push(`/(tabs)/chats/${data.chatId}` as any);
  }
}

export function usePushNotifications() {
  useEffect(() => {
    try {
      registerForPushNotificationsAsync().then((token) => {
        if (token) {
          // Send pushToken field to backend
          axiosClient.post(ENDPOINTS.USERS.PUSH_TOKEN, { pushToken: token })
            .catch((error) => console.error('Failed to register push token:', error));
        }
      }).catch((err) => console.log('Push notification error:', err));
    } catch (err) {
      console.log('Push notification hook error:', err);
    }
  }, []);
}

export default usePushNotifications;

// Configure Android notification channels, Android 13+ permissions, and EAS projectId
async function configureAndroidNotificationChannels() {
  if (Platform.OS !== 'android') return;

  await Promise.all([
    Notifications.setNotificationChannelAsync('calls', {
      name: 'Incoming Calls',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500],
      lightColor: '#10b981',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      sound: 'default',
    }),
    Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#3b82f6',
      sound: 'default',
    }),
    Notifications.setNotificationChannelAsync('social', {
      name: 'Social & Friend Requests',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: '#8b5cf6',
    }),
    Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders & Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#f59e0b',
      sound: 'default',
    }),
    Notifications.setNotificationChannelAsync('default', {
      name: 'General',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    }),
  ]);
}

async function requestNotificationPermissionCleanly(): Promise<boolean> {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
      }
    } catch (err) {
      console.warn('[usePushNotifications] Android 13+ POST_NOTIFICATIONS request error:', err);
    }
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  return finalStatus === 'granted';
}

async function registerForPushNotificationsAsync() {
  let token: string | null = null;

  await configureAndroidNotificationChannels();

  const permissionGranted = await requestNotificationPermissionCleanly();
  if (!permissionGranted) {
    console.log('Failed to get push token for push notification!');
    return null;
  }

  if (Device.isDevice) {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId || 'cf8f4065-35c0-409e-b2c1-4f4afb54c5cb';
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      console.log('Expo Push Token:', token);
    } catch (e: any) {
      console.warn('[usePushNotifications] Push token unavailable on emulator/dev build:', e?.message || e);
    }
  } else {
    console.log('Must use physical device for Push Notifications');
  }

  return token;
}
