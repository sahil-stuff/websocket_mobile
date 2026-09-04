import { useState, useEffect } from 'react';
import * as Location from 'expo-location';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

export function useMapState() {
  const [region, setRegion] = useState({
    latitude: 37.7749,
    longitude: -122.4194,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });
  const [currentLocation, setCurrentLocation] = useState<{latitude: number, longitude: number} | null>(null);

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      let initialLocation = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (!initialLocation) {
        initialLocation = await Location.getLastKnownPositionAsync();
      }
      if (initialLocation) {
        const coords = { latitude: initialLocation.coords.latitude, longitude: initialLocation.coords.longitude };
        setCurrentLocation(coords);
        setRegion(r => ({ ...r, ...coords }));
      }
      locationSubscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 10 },
        async (location) => {
          const coords = { latitude: location.coords.latitude, longitude: location.coords.longitude };
          setCurrentLocation(prev => {
            if (!prev) setRegion(r => ({ ...r, ...coords }));
            return coords;
          });
          const payload = { location: { lat: coords.latitude, lng: coords.longitude }, accuracy: location.coords.accuracy, timestamp: new Date().toISOString() };
          socketClient.getSocket()?.emit('location:update', payload);
          await axiosClient.post(ENDPOINTS.LOCATION.UPDATE, {
            coordinates: coords,
            accuracy: location.coords.accuracy
          }).catch(() => {});
        }
      );
    })();
    return () => { locationSubscription?.remove(); };
  }, []);

  const handleCenterLocation = () => {
    if (currentLocation) {
      setRegion(r => ({ ...r, latitude: currentLocation.latitude, longitude: currentLocation.longitude }));
    }
  };

  return { region, setRegion, currentLocation, handleCenterLocation };
}
