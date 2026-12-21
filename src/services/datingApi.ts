import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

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

export const datingApi = {
  getDiscoveryFeed: async (filters?: { maxDistance?: number; ageMin?: number; ageMax?: number; verifiedOnly?: boolean }) => {
    const res = await axiosClient.get(ENDPOINTS.DATING.DISCOVERY, { params: filters });
    return res.data;
  },
  swipe: async (profileId: string, action: 'like' | 'pass' | 'superlike') => {
    if (action === 'pass') {
      const res = await axiosClient.post(ENDPOINTS.DATING.PASS(profileId));
      return res.data;
    }
    const res = await axiosClient.post(ENDPOINTS.DATING.LIKE(profileId), {
      isSuperLike: action === 'superlike',
    });
    return res.data;
  },
  getMatches: async () => {
    const res = await axiosClient.get(ENDPOINTS.DATING.MATCHES);
    return res.data;
  },
  getProfile: async () => {
    const res = await axiosClient.get('/dating/profile');
    return res.data;
  },
  createProfile: async (data: any) => {
    const res = await axiosClient.post('/dating/profile/create', data);
    return res.data;
  },
  updateProfile: async (data: any) => {
    const res = await axiosClient.put('/dating/profile', data);
    return res.data;
  },
  updatePrivacy: async (settings: { incognitoMode?: boolean; paused?: boolean; distanceUnit?: 'km' | 'mi' }) => {
    const res = await axiosClient.put('/dating/profile/privacy', settings);
    return res.data;
  },
  deleteProfile: async () => {
    const res = await axiosClient.delete(ENDPOINTS.DATING.PROFILE);
    return res.data;
  },
};

export const discoveryApi = {
  getFeed: async () => {
    const res = await axiosClient.get(ENDPOINTS.DISCOVERY.FEED);
    return res.data;
  },
  like: async (profileId: string, isSuperLike?: boolean) => {
    const res = await axiosClient.post(ENDPOINTS.DISCOVERY.LIKE(profileId), { isSuperLike });
    return res.data;
  },
  pass: async (profileId: string) => {
    const res = await axiosClient.post(ENDPOINTS.DISCOVERY.PASS(profileId));
    return res.data;
  },
  getMatches: async () => {
    const res = await axiosClient.get(ENDPOINTS.DISCOVERY.MATCHES);
    return res.data;
  },
  unmatch: async (matchId: string) => {
    const res = await axiosClient.delete(ENDPOINTS.DISCOVERY.UNMATCH(matchId));
    return res.data;
  },
};