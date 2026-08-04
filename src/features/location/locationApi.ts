import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export async function fetchNearbyLocations(lat: number, lng: number, radius = 5000) {
  const response = await axiosClient.get(ENDPOINTS.LOCATION.NEARBY, {
    params: { lat, lng, radius },
  });
  return response.data;
}

export async function updateUserLocation(lat: number, lng: number) {
  const response = await axiosClient.post(ENDPOINTS.LOCATION.UPDATE, {
    latitude: lat,
    longitude: lng,
  });
  return response.data;
}

export async function fetchGeofences() {
  const response = await axiosClient.get(ENDPOINTS.LOCATION.GEOFENCES);
  return response.data;
}

export async function createGeofence(zoneData: { name: string; radius: number; latitude: number; longitude: number }) {
  const response = await axiosClient.post(ENDPOINTS.LOCATION.GEOFENCES, zoneData);
  return response.data;
}
