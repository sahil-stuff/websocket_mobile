import { NativeModules, Platform } from 'react-native';

const { GeofenceModule } = NativeModules;

export interface NativeGeofenceItem {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
  enterMessage?: string;
  exitMessage?: string;
  vibrateOnTrigger?: boolean;
}

export const NativeGeofence = {
  isAvailable: (): boolean => Platform.OS === 'android' && !!GeofenceModule,

  addGeofence: async (item: NativeGeofenceItem): Promise<boolean> => {
    if (Platform.OS === 'android' && GeofenceModule) {
      try {
        return await GeofenceModule.addGeofence(
          item.id,
          item.name,
          item.latitude,
          item.longitude,
          item.radius,
          item.notifyOnEnter !== false,
          item.notifyOnExit === true,
          item.enterMessage || null,
          item.exitMessage || null,
          item.vibrateOnTrigger !== false
        );
      } catch (e: any) {
        console.warn('[NativeGeofence] addGeofence notice:', e?.message || e);
        return false;
      }
    }
    return false;
  },

  removeGeofence: async (id: string): Promise<boolean> => {
    if (Platform.OS === 'android' && GeofenceModule) {
      try {
        return await GeofenceModule.removeGeofence(id);
      } catch (e: any) {
        console.warn('[NativeGeofence] removeGeofence notice:', e?.message || e);
        return false;
      }
    }
    return false;
  },

  removeAllGeofences: async (): Promise<boolean> => {
    if (Platform.OS === 'android' && GeofenceModule) {
      try {
        return await GeofenceModule.removeAllGeofences();
      } catch (e: any) {
        console.warn('[NativeGeofence] removeAllGeofences notice:', e?.message || e);
        return false;
      }
    }
    return false;
  },

  getRegisteredGeofences: async (): Promise<NativeGeofenceItem[]> => {
    if (Platform.OS === 'android' && GeofenceModule) {
      try {
        return await GeofenceModule.getRegisteredGeofences();
      } catch (e) {
        console.error('[NativeGeofence] getRegisteredGeofences error:', e);
        return [];
      }
    }
    return [];
  },
};
