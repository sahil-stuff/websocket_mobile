import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export interface FriendUser {
  _id: string;
  id?: string;
  name?: string;
  handle: string;
  email?: string;
  avatarUrl?: string;
  status?: string;
  lastSeen?: string;
  mutualFriendsCount?: number;
}

export interface FriendRequest {
  _id: string;
  requester: FriendUser | string;
  recipient: FriendUser | string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

interface FriendsState {
  friendsList: FriendUser[];
  friendRequests: FriendRequest[];
  suggestions: FriendUser[];
  loading: boolean;
  error: string | null;
}

const initialState: FriendsState = {
  friendsList: [],
  friendRequests: [],
  suggestions: [],
  loading: false,
  error: null,
};

export const fetchFriends = createAsyncThunk('friends/fetchFriends', async (_, { rejectWithValue }) => {
  try {
    const response = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
    return response.data.data || response.data;
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to fetch friends');
  }
});

export const fetchFriendRequests = createAsyncThunk('friends/fetchFriendRequests', async (_, { rejectWithValue }) => {
  try {
    const response = await axiosClient.get(ENDPOINTS.FRIENDS.REQUESTS);
    return response.data.data || response.data;
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to fetch friend requests');
  }
});

export const fetchSuggestions = createAsyncThunk('friends/fetchSuggestions', async (_, { rejectWithValue }) => {
  try {
    const response = await axiosClient.get(ENDPOINTS.FRIENDS.SUGGESTIONS);
    return response.data.data || response.data;
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to fetch suggestions');
  }
});

export const sendFriendRequest = createAsyncThunk('friends/sendRequest', async (userId: string, { rejectWithValue }) => {
  try {
    const response = await axiosClient.post(ENDPOINTS.FRIENDS.REQUEST, { userId });
    return response.data.data || response.data;
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to send friend request');
  }
});

export const acceptFriendRequest = createAsyncThunk('friends/acceptRequest', async (requestId: string, { rejectWithValue }) => {
  try {
    const response = await axiosClient.post(ENDPOINTS.FRIENDS.ACCEPT, { requestId });
    return { requestId, friend: response.data.data?.requester || response.data?.requester };
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to accept friend request');
  }
});

export const rejectFriendRequest = createAsyncThunk('friends/rejectRequest', async (requestId: string, { rejectWithValue }) => {
  try {
    await axiosClient.post(ENDPOINTS.FRIENDS.REJECT, { requestId });
    return requestId;
  } catch (error: any) {
    return rejectWithValue(error.response?.data?.message || 'Failed to reject friend request');
  }
});

const friendsSlice = createSlice({
  name: 'friends',
  initialState,
  reducers: {
    updateFriendPresence: (state, action: PayloadAction<{ userId: string; status: string; lastSeen?: string }>) => {
      const friend = state.friendsList.find(f => f._id === action.payload.userId || f.id === action.payload.userId);
      if (friend) {
        friend.status = action.payload.status;
        if (action.payload.lastSeen) {
          friend.lastSeen = action.payload.lastSeen;
        }
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFriends.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(fetchFriends.fulfilled, (state, action) => {
        state.loading = false;
        state.friendsList = action.payload;
      })
      .addCase(fetchFriends.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchFriendRequests.fulfilled, (state, action) => {
        state.friendRequests = action.payload;
      })
      .addCase(fetchSuggestions.fulfilled, (state, action) => {
        state.suggestions = action.payload;
      })
      .addCase(acceptFriendRequest.fulfilled, (state, action) => {
        state.friendRequests = state.friendRequests.filter(req => req._id !== action.payload.requestId);
        if (action.payload.friend) {
          state.friendsList.push(action.payload.friend as FriendUser);
        }
      })
      .addCase(rejectFriendRequest.fulfilled, (state, action) => {
        state.friendRequests = state.friendRequests.filter(req => req._id !== action.payload);
      })
      .addCase(sendFriendRequest.fulfilled, (state, action) => {
        state.suggestions = state.suggestions.filter(s => s._id !== action.meta.arg && s.id !== action.meta.arg);
      });
  },
});

export const { updateFriendPresence } = friendsSlice.actions;
export default friendsSlice.reducer;
