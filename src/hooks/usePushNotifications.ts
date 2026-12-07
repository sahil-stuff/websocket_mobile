import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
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

export function usePushNotifications() {
  useEffect(() => {
    try {
      registerForPushNotificationsAsync().then((token) => {
        if (token) {
          axiosClient.post(ENDPOINTS.USERS.PUSH_TOKEN, { token })
            .catch((error) => console.error('Failed to register push token:', error));
        }
      }).catch((err) => console.log('Push notification error:', err));
    } catch (err) {
      console.log('Push notification hook error:', err);
    }
  }, []);
}

export default usePushNotifications;

async function registerForPushNotificationsAsync() {
  let token;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('Failed to get push token for push notification!');
      return null;
    }
    
    // Learn more about projectId:
    // https://docs.expo.dev/push-notifications/push-notifications-setup/#configure-projectid
    try {
      token = (await Notifications.getExpoPushTokenAsync()).data;
      console.log('Expo Push Token:', token);
    } catch (e: any) {
      console.warn('[usePushNotifications] Push token unavailable on emulator/dev build:', e?.message || e);
    }
  } else {
    console.log('Must use physical device for Push Notifications');
  }

  return token;
}
