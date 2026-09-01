import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

// Types
export interface DatingProfile {
  _id: string;
  displayName: string;
  age: number;
  gender: string;
  photos: { url: string; isPrimary: boolean }[];
  bio?: string;
  interests?: string[];
  profession?: string;
  compatibilityScore?: number;
  location?: { coordinates: [number, number] };
}

export interface Match {
  _id: string;
  datingProfiles: DatingProfile[];
  matchedAt: string;
  compatibilityScore: number;
  lastMessage?: { content: string; createdAt: string; senderId: string };
}

export interface Event {
  _id: string;
  title: string;
  description: string;
  coverImage?: string;
  startTime: string;
  endTime: string;
  location: { name: string; coordinates: [number, number] };
  attendeesCount: number;
  maxAttendees?: number;
  price?: number;
  category: string;
  isRsvped?: boolean;
  host: { _id: string; displayName: string; avatar?: string };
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

// Auth API
export const authApi = {
  login: async (email: string, password: string) => {
    const res = await axiosClient.post(ENDPOINTS.AUTH.LOGIN, { email, password });
    return res.data;
  },
  register: async (data: { email: string; password: string; name: string; handle: string }) => {
    const res = await axiosClient.post(ENDPOINTS.AUTH.REGISTER, data);
    return res.data;
  },
  refreshToken: async (refreshToken: string) => {
    const res = await axiosClient.post(ENDPOINTS.AUTH.REFRESH, { refreshToken });
    return res.data;
  },
  me: async () => {
    const res = await axiosClient.get(ENDPOINTS.AUTH.ME);
    return res.data;
  },
  logout: async () => {
    const res = await axiosClient.post(ENDPOINTS.AUTH.LOGOUT);
    return res.data;
  },
  updateProfile: async (data: Partial<any>) => {
    const res = await axiosClient.put(ENDPOINTS.USERS.PROFILE_UPDATE, data);
    return res.data;
  },
  updateSettings: async (data: any) => {
    const res = await axiosClient.put(ENDPOINTS.USERS.SETTINGS, data);
    return res.data;
  },
};