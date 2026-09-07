import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchCommunities = createAsyncThunk(
  'community/fetchCommunities',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.COMMUNITIES.LIST);
      return response.data.data || response.data || [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch communities');
    }
  }
);

export const fetchCommunityDetail = createAsyncThunk(
  'community/fetchDetail',
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.COMMUNITIES.DETAIL(id));
      return response.data.data?.community || response.data.community || response.data.data || response.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch community details');
    }
  }
);

export const joinCommunity = createAsyncThunk(
  'community/join',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.post(ENDPOINTS.COMMUNITIES.JOIN(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to join community');
    }
  }
);

export const leaveCommunity = createAsyncThunk(
  'community/leave',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.post(ENDPOINTS.COMMUNITIES.LEAVE(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to leave community');
    }
  }
);

interface CommunityState {
  communities: any[];
  activeCommunity: any | null;
  messages: Record<string, any[]>;
  isLoading: boolean;
  error: string | null;
}

const initialState: CommunityState = {
  communities: [],
  activeCommunity: null,
  messages: {},
  isLoading: false,
  error: null,
};

export const communitySlice = createSlice({
  name: 'community',
  initialState,
  reducers: {
    receiveCommunityMessage: (state, action: PayloadAction<{ communityId: string; message: any }>) => {
      const { communityId, message } = action.payload;
      if (!state.messages[communityId]) {
        state.messages[communityId] = [];
      }
      state.messages[communityId].push(message);
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCommunities.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchCommunities.fulfilled, (state, action) => {
        state.isLoading = false;
        state.communities = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchCommunities.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchCommunityDetail.fulfilled, (state, action) => {
        state.activeCommunity = action.payload;
      })
      .addCase(joinCommunity.fulfilled, (state, action) => {
        const comm = state.communities.find(c => (c._id || c.id) === action.payload);
        if (comm) comm.isMember = true;
      })
      .addCase(leaveCommunity.fulfilled, (state, action) => {
        const comm = state.communities.find(c => (c._id || c.id) === action.payload);
        if (comm) comm.isMember = false;
      });
  },
});

export const { receiveCommunityMessage } = communitySlice.actions;
export default communitySlice.reducer;
