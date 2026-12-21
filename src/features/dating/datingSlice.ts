import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export interface DatingProfile {
  _id: string;
  userId?: string;
  user?: string | { _id?: string; id?: string };
  displayName: string;
  age: number;
  gender: string;
  photos: { url: string; isPrimary: boolean }[];
  bio?: string;
  interests?: string[];
  profession?: string;
  compatibilityScore?: number;
}

export interface Match {
  _id: string;
  datingProfiles: DatingProfile[];
  otherProfile?: DatingProfile;
  matchedUser?: DatingProfile;
  matchedAt: string;
  compatibilityScore: number;
}

interface DatingState {
  discoveryFeed: DatingProfile[];
  matches: Match[];
  likesReceived: any[];
  isLoading: boolean;
  error: string | null;
}

const initialState: DatingState = {
  discoveryFeed: [],
  matches: [],
  likesReceived: [],
  isLoading: false,
  error: null,
};

export function normalizeFeedPayload(payload: any): DatingProfile[] {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.profiles)) return payload.profiles;
  return [];
}

export function normalizeMatchesPayload(payload: any): Match[] {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.matches)) return payload.matches;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.matches)) return payload.data.matches;
  return [];
}

export const fetchDiscoveryFeed = createAsyncThunk(
  'dating/fetchDiscoveryFeed',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.DATING.DISCOVERY);
      return normalizeFeedPayload(response.data);
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch discovery feed');
    }
  }
);

export const fetchMatches = createAsyncThunk(
  'dating/fetchMatches',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.DATING.MATCHES);
      return normalizeMatchesPayload(response.data);
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch matches');
    }
  }
);

export const swipeProfile = createAsyncThunk(
  'dating/swipeProfile',
  async (
    { profileId, action, isSuperLike = false }: { profileId: string; action: 'like' | 'pass'; isSuperLike?: boolean },
    { rejectWithValue }
  ) => {
    try {
      if (action === 'like') {
        const res = await axiosClient.post(ENDPOINTS.DATING.LIKE(profileId), { isSuperLike });
        return res.data;
      } else {
        const res = await axiosClient.post(ENDPOINTS.DATING.PASS(profileId));
        return res.data;
      }
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Swipe failed');
    }
  }
);

const datingSlice = createSlice({
  name: 'dating',
  initialState,
  reducers: {
    newMatchReceived: (state, action: PayloadAction<{ match: Match }>) => {
      const incoming = action.payload.match;
      if (incoming && !state.matches.some((m) => String(m._id) === String(incoming._id))) {
        state.matches.unshift(incoming);
      }
    },
    likeReceived: (state, action: PayloadAction<{ profile: DatingProfile; isSuperLike: boolean; timestamp: string }>) => {
      state.likesReceived.unshift(action.payload);
    },
    removeProfileFromFeed: (state, action: PayloadAction<string>) => {
      state.discoveryFeed = state.discoveryFeed.filter((p) => String(p._id) !== String(action.payload));
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDiscoveryFeed.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchDiscoveryFeed.fulfilled, (state, action) => {
        state.isLoading = false;
        state.discoveryFeed = normalizeFeedPayload(action.payload);
      })
      .addCase(fetchDiscoveryFeed.rejected, (state, action) => {
        state.isLoading = false;
        state.error = (action.payload as string) || 'Failed to fetch discovery feed';
      })
      .addCase(fetchMatches.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchMatches.fulfilled, (state, action) => {
        state.isLoading = false;
        state.matches = normalizeMatchesPayload(action.payload);
      })
      .addCase(fetchMatches.rejected, (state, action) => {
        state.isLoading = false;
        state.error = (action.payload as string) || 'Failed to fetch matches';
      });
  },
});

export const { newMatchReceived, likeReceived, removeProfileFromFeed } = datingSlice.actions;
export default datingSlice.reducer;
