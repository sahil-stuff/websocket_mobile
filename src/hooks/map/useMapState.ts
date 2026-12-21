import { useState, useEffect, useRef, useCallback } from 'react';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { locationApi } from '../../services/locationApi';
import { socketClient } from '../../core/socket/socketClient';
import { PRIVACY_STORAGE_KEY } from '../../components/map/GhostModeBanner';

export interface BroadcastPrivacyState {
  loaded?: boolean;
  ghostMode?: boolean;
  visibility?: string;
  shareLocation?: boolean;
}

export function shouldBroadcastLocation(privacy: BroadcastPrivacyState | null | undefined): boolean {
  if (!privacy || privacy.loaded !== true) return false;
  if (privacy.ghostMode === true) return false;
  if (privacy.visibility === 'nobody') return false;
  if (privacy.shareLocation === false) return false;
  return true;
}

export function convertSpeedMsToKmh(speedMs: number | null | undefined): number {
  if (typeof speedMs !== 'number' || !Number.isFinite(speedMs) || speedMs <= 0) return 0;
  return Math.round(speedMs * 3.6);
}

function approxDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function useMapState() {
  const [region, setRegion] = useState({
    latitude: 28.6139,
    longitude: 77.209,
    latitudeDelta: 0.04,
    longitudeDelta: 0.04,
  });
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [heading, setHeading] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [centerTrigger, setCenterTrigger] = useState(0);

  const lastRestPushRef = useRef(0);
  const lastRestCoordsRef = useRef<{ latitude: number; longitude: number } | null>(null);
  // Fail-closed until hydrated from server/storage
  const privacyRef = useRef<BroadcastPrivacyState>({
    loaded: false,
    ghostMode: true,
    visibility: 'nobody',
    shareLocation: false,
  });

  const refreshPrivacy = useCallback(async () => {
    let next: BroadcastPrivacyState = { ...privacyRef.current };
    try {
      const raw = await AsyncStorage.getItem(PRIVACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        next = {
          loaded: true,
          ghostMode: Boolean(parsed.ghostMode),
          visibility: parsed.visibility || 'friends',
          shareLocation: parsed.shareLocation !== false,
        };
      }
    } catch {}

    try {
      const res = await locationApi.getSettings();
      const s = res?.settings || res;
      if (s && typeof s === 'object') {
        next = {
          loaded: true,
          ghostMode: Boolean(s.ghostMode),
          visibility: s.visibility || 'friends',
          shareLocation: s.shareLocation !== false,
        };
      }
    } catch {}

    privacyRef.current = next;
    return next;
  }, []);

  const setGhostModeImmediate = useCallback((enabled: boolean) => {
    privacyRef.current = {
      ...privacyRef.current,
      loaded: true,
      ghostMode: enabled,
    };
  }, []);

  useEffect(() => {
    let posSub: Location.LocationSubscription | null = null;
    let headingSub: Location.LocationSubscription | null = null;
    let active = true;

    (async () => {
      await refreshPrivacy();
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || !active) return;

      const initial = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (initial && active) {
        const coords = { latitude: initial.coords.latitude, longitude: initial.coords.longitude };
        setCurrentLocation(coords);
        setRegion((prev) => ({ ...prev, ...coords }));
      }

      headingSub = await Location.watchHeadingAsync((h) => {
        if (!active) return;
        const deg = typeof h.trueHeading === 'number' && h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (typeof deg === 'number' && Number.isFinite(deg) && deg >= 0) {
          setHeading(deg);
        }
      }).catch(() => null);

      posSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 2500, distanceInterval: 5 },
        async (loc) => {
          if (!active) return;
          const { latitude, longitude, accuracy, heading: h, speed: sp } = loc.coords;
          setCurrentLocation({ latitude, longitude });
          if (typeof h === 'number' && Number.isFinite(h) && h >= 0) setHeading(h);
          setSpeed(convertSpeedMsToKmh(sp));

          if (!shouldBroadcastLocation(privacyRef.current)) return;

          const sock = socketClient.getSocket();
          const isSocketConnected = Boolean(sock?.connected);
          if (isSocketConnected) {
            sock!.emit('location:update', {
              location: { latitude, longitude },
              accuracy: accuracy ?? undefined,
            });
          }

          // Single-channel preference: only use REST immediately when disconnected,
          // or throttle REST persistence to >= 30s / >= 25m movement when connected.
          const now = Date.now();
          const elapsed = now - lastRestPushRef.current;
          const moved = lastRestCoordsRef.current
            ? approxDistanceMeters(lastRestCoordsRef.current.latitude, lastRestCoordsRef.current.longitude, latitude, longitude)
            : Infinity;

          if ((!isSocketConnected && elapsed >= 5000) || (elapsed >= 30000 && moved >= 25)) {
            lastRestPushRef.current = now;
            lastRestCoordsRef.current = { latitude, longitude };
            locationApi.updateLocation(latitude, longitude, accuracy ?? undefined).catch(() => {});
          }
        }
      );
    })();

    return () => {
      active = false;
      posSub?.remove();
      headingSub?.remove();
    };
  }, [refreshPrivacy]);

  const handleCenterLocation = useCallback(() => {
    if (currentLocation) {
      setRegion((prev) => ({
        ...prev,
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      }));
      setCenterTrigger((n) => n + 1);
    }
  }, [currentLocation]);

  return {
    region,
    setRegion,
    currentLocation,
    heading,
    speed,
    handleCenterLocation,
    centerTrigger,
    refreshPrivacy,
    setGhostModeImmediate,
  };
}
