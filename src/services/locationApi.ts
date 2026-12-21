import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

export interface Event {
  _id: string;
  title: string;
  description: string;
  coverImage?: string;
  startDate?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  location: { name?: string; address?: string | { formatted?: string }; coordinates: [number, number] };
  attendeeCount?: number;
  attendeesCount?: number;
  maxAttendees?: number;
  price?: number;
  category: string;
  isRsvped?: boolean;
  organizer?: { _id: string; displayName?: string; name?: string; avatar?: string };
  host?: { _id: string; displayName?: string; name?: string; avatar?: string };
}

export interface Geofence {
  _id: string;
  name: string;
  radius: number;
  center: { type: 'Point'; coordinates: [number, number] };
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
  enterMessage?: string;
  exitMessage?: string;
  isActive: boolean;
  lastTriggered?: string;
}

export interface Business {
  _id: string;
  name: string;
  description: string;
  category: string;
  imageUrl?: string;
  coverImage?: string;
  rating: number;
  reviewCount: number;
  location: { coordinates: [number, number]; address: string };
  distance?: number;
  isOpen: boolean;
  hours?: { open: string; close: string };
  isFavorite?: boolean;
}

export interface LocationData {
  users: any[];
  events: Event[];
  businesses: Business[];
  geofences: Geofence[];
}

export const locationApi = {
  getNearby: async (params: { lat: number; lng: number; radius?: number; layers?: string }) => {
    const res = await axiosClient.get(ENDPOINTS.LOCATION.NEARBY, { params });
    return res.data;
  },
  getMapDataV2: async (params: {
    lat?: number;
    lng?: number;
    radius?: number;
    bbox?: string;
    layers?: string;
  }) => {
    const res = await axiosClient.get('/map/data', {
      params: { ...params, schemaVersion: 2 },
    });
    return res.data;
  },
  updateLocation: async (latitude: number, longitude: number, accuracy?: number) => {
    const res = await axiosClient.post(ENDPOINTS.LOCATION.UPDATE, { latitude, longitude, accuracy });
    return res.data;
  },
  getGeofences: async () => {
    const res = await axiosClient.get(ENDPOINTS.LOCATION.GEOFENCES);
    return res.data;
  },
  createGeofence: async (data: { name: string; radius: number; latitude?: number; longitude?: number; center?: any; notifyOnEnter?: boolean; notifyOnExit?: boolean; enterMessage?: string; exitMessage?: string }) => {
    const lat = data.latitude ?? 0;
    const lng = data.longitude ?? 0;
    const payload = {
      name: data.name,
      radius: Number(data.radius) || 500,
      center: data.center || {
        type: 'Point',
        coordinates: [lng, lat]
      },
      notifyOnEnter: data.notifyOnEnter,
      notifyOnExit: data.notifyOnExit,
      enterMessage: data.enterMessage,
      exitMessage: data.exitMessage,
    };
    const res = await axiosClient.post(ENDPOINTS.LOCATION.GEOFENCES, payload);
    return res.data;
  },
  deleteGeofence: async (id: string) => {
    const res = await axiosClient.delete(`${ENDPOINTS.LOCATION.GEOFENCES}/${id}`);
    return res.data;
  },
  updatePrivacy: async (settings: { ghostMode?: boolean; fuzzyLocation?: boolean; fuzzyRadius?: number; visibility?: string }) => {
    const res = await axiosClient.put('/location/privacy', settings);
    return res.data;
  },
  getSettings: async () => {
    const res = await axiosClient.get('/location/settings');
    return res.data;
  },
  getHistory: async (limit?: number) => {
    const res = await axiosClient.get(ENDPOINTS.LOCATION.HISTORY, {
      params: limit ? { limit } : undefined,
    });
    return res.data;
  },
  clearHistory: async () => {
    const res = await axiosClient.delete(ENDPOINTS.LOCATION.HISTORY);
    return res.data;
  },
  getRoute: async (origin: { lat: number; lng: number }, destination: { lat: number; lng: number }, profile: string = 'driving') => {
    const res = await axiosClient.get(ENDPOINTS.MAP.ROUTE, {
      params: {
        from: `${origin.lat},${origin.lng}`,
        to: `${destination.lat},${destination.lng}`,
        profile,
      },
    });
    return res.data;
  },
  searchPlaces: async (query: string, lat?: number, lng?: number) => {
    const res = await axiosClient.get(ENDPOINTS.SEARCH.PLACES, { params: { q: query, lat, lng } });
    return res.data;
  },
};

export const eventsApi = {
  getNearby: async (params?: { lat?: number; lng?: number; radius?: number; category?: string }) => {
    const res = await axiosClient.get(ENDPOINTS.EVENTS.NEARBY, { params });
    return res.data;
  },
  getById: async (id: string) => {
    const res = await axiosClient.get(ENDPOINTS.EVENTS.DETAIL(id));
    return res.data;
  },
  create: async (data: any) => {
    const res = await axiosClient.post(ENDPOINTS.EVENTS.CREATE, data);
    return res.data;
  },
  rsvp: async (id: string, anonymous?: boolean) => {
    const res = await axiosClient.post(ENDPOINTS.EVENTS.RSVP(id), { anonymous });
    return res.data;
  },
  getAttendees: async (id: string) => {
    const res = await axiosClient.get(ENDPOINTS.EVENTS.ATTENDEES(id));
    return res.data;
  },
  checkin: async (id: string) => {
    const res = await axiosClient.post(ENDPOINTS.EVENTS.CHECKIN(id));
    return res.data;
  },
  cancel: async (id: string) => {
    const res = await axiosClient.post(ENDPOINTS.EVENTS.CANCEL(id));
    return res.data;
  },
};

export const businessesApi = {
  getAll: async (params?: { category?: string; search?: string; lat?: number; lng?: number; radius?: number }) => {
    const res = await axiosClient.get(ENDPOINTS.BUSINESSES.LIST, { params });
    return res.data;
  },
  getNearby: async (params: { lat: number; lng: number; radius?: number; category?: string; limit?: number }) => {
    const res = await axiosClient.get(`${ENDPOINTS.BUSINESSES.LIST}/nearby`, { params });
    return res.data;
  },
  getById: async (id: string) => {
    const res = await axiosClient.get(`${ENDPOINTS.BUSINESSES.LIST}/${id}`);
    return res.data;
  },
  create: async (data: any) => {
    const res = await axiosClient.post(ENDPOINTS.BUSINESSES.LIST, data);
    return res.data;
  },
  update: async (id: string, data: any) => {
    const res = await axiosClient.put(`${ENDPOINTS.BUSINESSES.LIST}/${id}`, data);
    return res.data;
  },
  delete: async (id: string) => {
    const res = await axiosClient.delete(`${ENDPOINTS.BUSINESSES.LIST}/${id}`);
    return res.data;
  },
  toggleFavorite: async (id: string) => {
    const res = await axiosClient.post(`${ENDPOINTS.BUSINESSES.LIST}/${id}/favorite`);
    return res.data;
  },
  checkin: async (id: string) => {
    const res = await axiosClient.post(`${ENDPOINTS.BUSINESSES.LIST}/${id}/checkin`);
    return res.data;
  },
  getReviews: async (id: string) => {
    const res = await axiosClient.get(`${ENDPOINTS.BUSINESSES.LIST}/${id}/reviews`);
    return res.data;
  },
  postReview: async (id: string, data: { rating: number; comment?: string }) => {
    const res = await axiosClient.post(`${ENDPOINTS.BUSINESSES.LIST}/${id}/review`, data);
    return res.data;
  },
  getPromotions: async (id: string) => {
    const res = await axiosClient.get(`${ENDPOINTS.BUSINESSES.LIST}/${id}/promotions`);
    return res.data;
  },
  redeemPromotion: async (id: string, promoId: string) => {
    const res = await axiosClient.post(`${ENDPOINTS.BUSINESSES.LIST}/${id}/promotions/${promoId}/redeem`);
    return res.data;
  },
};