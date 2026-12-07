import { useState, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { socketClient } from '../../core/socket/socketClient';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function useMapState() {
  const isMounted = useRef(true);
  const lastRestUpdateRef = useRef<number>(0);
  const hasAcquiredAccurateGps = useRef<boolean>(false);
  const [region, setRegion] = useState({
    latitude: 28.6139,
    longitude: 77.2090,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });
  const [currentLocation, setCurrentLocation] = useState<{latitude: number, longitude: number} | null>(null);
  const [heading, setHeading] = useState<number>(0);
  const [speed, setSpeed] = useState<number>(0);
  const [centerTrigger, setCenterTrigger] = useState<number>(0);

  useEffect(() => {
    isMounted.current = true;
    let locationSubscription: Location.LocationSubscription | null = null;
    let headingSubscription: Location.LocationSubscription | null = null;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || !isMounted.current) return;

        // Fetch last known location first to initialize quickly without native lock
        let initialLocation = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!initialLocation) {
          initialLocation = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
        }
        
        if (initialLocation && isMounted.current) {
          const coords = { latitude: initialLocation.coords.latitude, longitude: initialLocation.coords.longitude };
          setCurrentLocation(coords);
          setRegion(r => ({ ...r, ...coords }));
        }

        // Continuous Location Watcher with High accuracy for real-time GPS road tracking
        const watchAccuracy = Location.Accuracy.High;
        
        locationSubscription = await Location.watchPositionAsync(
          { accuracy: watchAccuracy, timeInterval: 1000, distanceInterval: 1 },
          (location) => {
            if (!isMounted.current || !location || !location.coords) return;
            const coords = { latitude: location.coords.latitude, longitude: location.coords.longitude };
            
            setCurrentLocation(prev => {
              if (!prev || !hasAcquiredAccurateGps.current) {
                hasAcquiredAccurateGps.current = true;
                setRegion(r => ({ ...r, ...coords }));
                return coords;
              }
              const dist = calculateDistanceMeters(prev.latitude, prev.longitude, coords.latitude, coords.longitude);
              if (dist < 0.5) return prev;
              return coords;
            });

            const currentSpeedMps = location.coords.speed || 0;
            setSpeed(currentSpeedMps > 0 ? Math.round(currentSpeedMps * 3.6) : 0);

            // Real-time socket broadcast (immediate non-blocking)
            const payload = { location: { lat: coords.latitude, lng: coords.longitude }, accuracy: location.coords.accuracy, timestamp: new Date().toISOString() };
            socketClient.getSocket()?.emit('location:update', payload);

            // Throttled REST persistence (runs non-blocking every 5 seconds)
            const now = Date.now();
            if (now - lastRestUpdateRef.current > 5000) {
              lastRestUpdateRef.current = now;
              axiosClient.post(ENDPOINTS.LOCATION.UPDATE, {
                coordinates: coords,
                accuracy: location.coords.accuracy
              }).catch(() => {});
            }
          }
        ).catch((err) => {
          console.warn('[useMapState] watchPositionAsync subscription error:', err);
          return null;
        });

        // Compass Heading Watcher wrapped safely
        try {
          headingSubscription = await Location.watchHeadingAsync((headingData) => {
            if (!isMounted.current || !headingData) return;
            const angle = headingData.trueHeading >= 0 ? headingData.trueHeading : headingData.magHeading;
            if (typeof angle === 'number' && !isNaN(angle)) {
              setHeading(prev => {
                const diff = Math.abs(angle - prev);
                if (diff < 2) return prev;
                return Math.round(prev * 0.6 + angle * 0.4);
              });
            }
          }).catch(() => null);
        } catch (e) {
          console.log('[useMapState] Heading watch error:', e);
        }
      } catch (err) {
        console.warn('[useMapState] General location setup error:', err);
      }
    })();

    return () => { 
      isMounted.current = false;
      if (locationSubscription) {
        try { locationSubscription.remove(); } catch(e){}
      }
      if (headingSubscription) {
        try { headingSubscription.remove(); } catch(e){}
      }
    };
  }, []);

  const handleCenterLocation = async () => {
    setCenterTrigger(Date.now());
    if (currentLocation) {
      setRegion(r => ({ ...r, latitude: currentLocation.latitude, longitude: currentLocation.longitude }));
    }
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        let loc = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!loc) {
          loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
        }
        if (loc && isMounted.current) {
          const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
          setCurrentLocation(coords);
          setRegion(r => ({ ...r, ...coords }));
        }
      }
    } catch (e) {
      console.log('Error getting current location on center click:', e);
    }
  };

  return { region, setRegion, currentLocation, heading, speed, handleCenterLocation, centerTrigger };
}
