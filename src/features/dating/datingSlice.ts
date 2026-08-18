import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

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
}

export interface Match {
  _id: string;
  datingProfiles: DatingProfile[];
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

export const fetchDiscoveryFeed = createAsyncThunk(
  'dating/fetchDiscoveryFeed',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.DATING.DISCOVERY);
      return response.data.data;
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
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch matches');
    }
  }
);

export const swipeProfile = createAsyncThunk(
  'dating/swipeProfile',
  async ({ profileId, action, isSuperLike = false }: { profileId: string; action: 'like' | 'pass'; isSuperLike?: boolean }, { rejectWithValue }) => {
    try {
      if (action === 'like') {
        const res = await axiosClient.post(`/dating/discovery/like/${profileId}`, { isSuperLike });
        return res.data;
      } else {
        const res = await axiosClient.post(`/dating/discovery/pass/${profileId}`);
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
      state.matches.unshift(action.payload.match);
    },
    likeReceived: (state, action: PayloadAction<{ profile: DatingProfile, isSuperLike: boolean, timestamp: string }>) => {
      state.likesReceived.unshift(action.payload);
    },
    removeProfileFromFeed: (state, action: PayloadAction<string>) => {
      state.discoveryFeed = state.discoveryFeed.filter(p => p._id !== action.payload);
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDiscoveryFeed.pending, (state) => {
        state.isLoading = true;
      })
      .addCase(fetchDiscoveryFeed.fulfilled, (state, action) => {
        state.isLoading = false;
        state.discoveryFeed = action.payload || [];
      })
      .addCase(fetchDiscoveryFeed.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchMatches.fulfilled, (state, action) => {
        state.matches = action.payload?.matches || [];
      });
  },
});

export const { newMatchReceived, likeReceived, removeProfileFromFeed } = datingSlice.actions;
export default datingSlice.reducer;
