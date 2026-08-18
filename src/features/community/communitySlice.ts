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

interface CommunityState {
  communities: any[];
  messages: Record<string, any[]>;
  isLoading: boolean;
  error: string | null;
}

const initialState: CommunityState = {
  communities: [],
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
      });
  },
});

export const { receiveCommunityMessage } = communitySlice.actions;
export default communitySlice.reducer;
