/**
 * Mobile Push Notification Manager
 * 
 * Handles Expo Push Token registration and foreground/background notification listeners.
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { axiosClient } from '../api/axiosClient';
import { ENDPOINTS } from '../api/endpoints';

// Configure default notification handler
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Register device Expo Push Token with backend
 */
export const registerForPushNotifications = async (): Promise<string | null> => {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[PushManager] Push notification permission not granted');
      return null;
    }

    let pushToken: string | null = null;
    try {
      const tokenData = await Notifications.getExpoPushTokenAsync();
      pushToken = tokenData.data;
      console.log('[PushManager] Registered Expo Push Token:', pushToken);

      // Save token to backend MongoDB
      await axiosClient.post(ENDPOINTS.USERS.PUSH_TOKEN, { pushToken });
    } catch (pushErr: any) {
      console.warn('[PushManager] Push token disabled on dev build:', pushErr.message || pushErr);
      return null;
    }

    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#3b82f6',
      });
    }

    return pushToken;
  } catch (err: any) {
    console.warn('[PushManager] Push token registration warning:', err.message || err);
    return null;
  }
};

/**
 * Attach notification click listener for deep linking
 * @param onNotificationClick Callback function when notification is tapped
 */
export const setupNotificationClickListener = (
  onNotificationClick: (data: any) => void
) => {
  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const data = response.notification.request.content.data;
      if (data) {
        onNotificationClick(data);
      }
    }
  );

  return () => subscription.remove();
};
