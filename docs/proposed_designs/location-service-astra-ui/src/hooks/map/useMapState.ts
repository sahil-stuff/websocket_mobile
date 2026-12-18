import { useState, useEffect, useRef, useCallback } from 'react';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { locationApi } from '../../services/locationApi';
import { socketClient } from '../../core/socket/socketClient';
import { PRIVACY_STORAGE_KEY } from '../../components/map/GhostModeBanner';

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
  const ghostModeRef = useRef(false);

  const syncGhostFlag = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(PRIVACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        ghostModeRef.current = Boolean(parsed.ghostMode);
      }
    } catch {}
  }, []);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let active = true;

    (async () => {
      await syncGhostFlag();
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || !active) return;

      const initial = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (initial && active) {
        const coords = { latitude: initial.coords.latitude, longitude: initial.coords.longitude };
        setCurrentLocation(coords);
        setRegion((prev) => ({ ...prev, ...coords }));
      }

      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 2500, distanceInterval: 5 },
        async (loc) => {
          if (!active) return;
          const { latitude, longitude, accuracy, heading: h, speed: sp } = loc.coords;
          setCurrentLocation({ latitude, longitude });
          if (typeof h === 'number' && Number.isFinite(h) && h >= 0) setHeading(h);
          if (typeof sp === 'number' && Number.isFinite(sp) && sp >= 0) setSpeed(sp);

          await syncGhostFlag();
          if (ghostModeRef.current) return; // Fail-closed: never broadcast GPS in Ghost Mode

          // Emit normalized { location: { latitude, longitude } } matching useRealTime.ts
          const sock = socketClient.getSocket();
          if (sock?.connected) {
            sock.emit('location:update', {
              location: { latitude, longitude },
              accuracy: accuracy ?? undefined,
            });
          }

          const now = Date.now();
          if (now - lastRestPushRef.current >= 5000) {
            lastRestPushRef.current = now;
            locationApi.updateLocation(latitude, longitude, accuracy ?? undefined).catch(() => {});
          }
        }
      );
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, [syncGhostFlag]);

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

  return { region, setRegion, currentLocation, heading, speed, handleCenterLocation, centerTrigger };
}
