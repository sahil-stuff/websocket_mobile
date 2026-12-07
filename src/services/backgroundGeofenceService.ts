import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Vibration, Platform } from 'react-native';
import { NativeGeofence } from './nativeGeofenceModule';

export const GEOFENCE_BACKGROUND_TASK = 'GEOFENCE_BACKGROUND_TASK';

let TaskManager: any = null;
try {
  TaskManager = require('expo-task-manager');
} catch (e) {
  console.log('[BackgroundGeofence] expo-task-manager module not available natively.');
}

// Define Fallback OS-level Background Geofence Task for Expo Go / iOS
if (TaskManager && typeof TaskManager.defineTask === 'function') {
  try {
    TaskManager.defineTask(GEOFENCE_BACKGROUND_TASK, async ({ data, error }: any) => {
      if (error) {
        console.error('[BackgroundGeofenceTask] Task Error:', error);
        return;
      }

      if (data) {
        const { eventType, region } = data;
        const isEnter = eventType === Location.GeofencingEventType.Enter;
        const isExit = eventType === Location.GeofencingEventType.Exit;

        if (!isEnter && !isExit) return;

        const title = isEnter
          ? `📥 Entered Zone: ${region.identifier || 'Geofence'}`
          : `📤 Exited Zone: ${region.identifier || 'Geofence'}`;
          
        const body = isEnter
          ? (region.enterMessage || 'You crossed inside the geofence radius.')
          : (region.exitMessage || 'You crossed outside the geofence radius.');

        // Trigger haptic vibration if enabled
        if (region.vibrateOnTrigger !== false) {
          Vibration.vibrate([0, 300, 150, 300]);
        }

        // Schedule high-priority local push notification on lock screen
        try {
          await Notifications.scheduleNotificationAsync({
            content: {
              title,
              body,
              sound: true,
              priority: Notifications.AndroidNotificationPriority.HIGH,
            },
            trigger: null,
          });
        } catch (err) {
          console.warn('[BackgroundGeofenceTask] Could not trigger local notification:', err);
        }
      }
    });
  } catch (e) {
    console.warn('[BackgroundGeofenceTask] Could not define TaskManager task:', e);
  }
}

/**
 * Register or update active regions with OS-level Android GeofencingClient / Fallback
 */
export const syncBackgroundGeofences = async (geofencesList: any[]): Promise<boolean> => {
  try {
    // Check if native Android GeofenceModule is available
    if (NativeGeofence.isAvailable()) {
      await NativeGeofence.removeAllGeofences();

      for (const g of geofencesList) {
        let lat = g.latitude;
        let lng = g.longitude;
        if (Array.isArray(g.center?.coordinates) && g.center.coordinates.length === 2) {
          lng = g.center.coordinates[0];
          lat = g.center.coordinates[1];
        }

        if (isNaN(Number(lat)) || isNaN(Number(lng))) continue;

        await NativeGeofence.addGeofence({
          id: g.name || g._id || g.id || String(Math.random()),
          name: g.name || 'Geofence Zone',
          latitude: Number(lat),
          longitude: Number(lng),
          radius: Number(g.radius) || 500,
          notifyOnEnter: g.notifyOnEnter !== false,
          notifyOnExit: g.notifyOnExit === true,
          enterMessage: g.enterMessage || undefined,
          exitMessage: g.exitMessage || undefined,
          vibrateOnTrigger: g.vibrateOnTrigger !== false,
        });
      }

      console.log(`[NativeGeofence] Registered ${geofencesList.length} OS-level Android geofence zones via GeofencingClient.`);
      return true;
    }

    // Safely check Expo background location permissions
    let bgGranted = false;
    try {
      const { status } = await Location.requestBackgroundPermissionsAsync();
      bgGranted = status === 'granted';
    } catch (permErr: any) {
      console.log('[BackgroundGeofence] Location permission notice:', permErr?.message || permErr);
    }

    if (!bgGranted) {
      console.warn('[BackgroundGeofence] Background location permission not active in current build.');
      return false;
    }

    // Fallback for iOS / Expo Go
    const regions: Location.LocationRegion[] = geofencesList.map((g) => {
      let lat = g.latitude;
      let lng = g.longitude;
      if (Array.isArray(g.center?.coordinates) && g.center.coordinates.length === 2) {
        lng = g.center.coordinates[0];
        lat = g.center.coordinates[1];
      }
      return {
        identifier: g.name || g._id || g.id,
        latitude: Number(lat),
        longitude: Number(lng),
        radius: Number(g.radius) || 500,
        notifyOnEnter: g.notifyOnEnter !== false,
        notifyOnExit: g.notifyOnExit !== false,
      };
    }).filter(r => !isNaN(r.latitude) && !isNaN(r.longitude));

    if (regions.length > 0) {
      await Location.startGeofencingAsync(GEOFENCE_BACKGROUND_TASK, regions);
      console.log(`[BackgroundGeofence] Successfully registered ${regions.length} OS-level geofence regions.`);
      return true;
    } else {
      await stopBackgroundGeofences();
      return true;
    }
  } catch (e) {
    console.error('[BackgroundGeofence] Error syncing background geofences:', e);
    return false;
  }
};

/**
 * Stop OS-level Background Geofencing
 */
export const stopBackgroundGeofences = async (): Promise<void> => {
  try {
    if (NativeGeofence.isAvailable()) {
      await NativeGeofence.removeAllGeofences();
      console.log('[NativeGeofence] Removed all Android native geofences.');
    }

    if (TaskManager && typeof TaskManager.isTaskRegisteredAsync === 'function') {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(GEOFENCE_BACKGROUND_TASK);
      if (isRegistered) {
        await Location.stopGeofencingAsync(GEOFENCE_BACKGROUND_TASK);
        console.log('[BackgroundGeofence] Stopped background geofencing task.');
      }
    }
  } catch (e) {
    console.error('[BackgroundGeofence] Error stopping background task:', e);
  }
};
