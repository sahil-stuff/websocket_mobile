import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchVoiceRooms = createAsyncThunk(
  'voice/fetchRooms',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.VOICE.ACTIVE);
      return response.data.data || response.data || [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch voice rooms');
    }
  }
);

// Bookmark thunks
export const fetchVoiceChannelBookmarks = createAsyncThunk(
  'voice/fetchBookmarks',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.VOICE.BOOKMARKS);
      return response.data.data || response.data || [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch bookmarks');
    }
  }
);

export const addVoiceChannelBookmark = createAsyncThunk(
  'voice/addBookmark',
  async (channelId: string, { rejectWithValue }) => {
    try {
      const response = await axiosClient.post(ENDPOINTS.VOICE.BOOKMARK(channelId));
      return response.data.data || response.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to add bookmark');
    }
  }
);

export const removeVoiceChannelBookmark = createAsyncThunk(
  'voice/removeBookmark',
  async (channelId: string, { rejectWithValue }) => {
    try {
      await axiosClient.delete(ENDPOINTS.VOICE.BOOKMARK(channelId));
      return channelId;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to remove bookmark');
    }
  }
);

interface VoiceState {
  rooms: any[];
  currentRoom: any | null;
  participants: any[];
  speakingUsers: string[];
  raisedHands: string[];
  isRecording: boolean;
  isScreenSharing: boolean;
  isLoading: boolean;
  error: string | null;
  bookmarks: any[];
  bookmarksLoading: boolean;
  bookmarksError: string | null;
}

const initialState: VoiceState = {
  rooms: [],
  currentRoom: null,
  participants: [],
  speakingUsers: [],
  raisedHands: [],
  isRecording: false,
  isScreenSharing: false,
  isLoading: false,
  error: null,
  bookmarks: [],
  bookmarksLoading: false,
  bookmarksError: null,
};

export const voiceSlice = createSlice({
  name: 'voice',
  initialState,
  reducers: {
    setCurrentRoom: (state, action: PayloadAction<any>) => {
      state.currentRoom = action.payload;
      state.participants = [];
      state.raisedHands = [];
      state.speakingUsers = [];
      state.isRecording = false;
    },
    leaveRoom: (state) => {
      state.currentRoom = null;
      state.participants = [];
      state.raisedHands = [];
      state.speakingUsers = [];
      state.isRecording = false;
    },
    channelCreated: (state, action: PayloadAction<any>) => {
      state.rooms.unshift(action.payload);
    },
    channelUpdated: (state, action: PayloadAction<any>) => {
      const idx = state.rooms.findIndex(r => r._id === action.payload._id);
      if (idx !== -1) state.rooms[idx] = action.payload;
      if (state.currentRoom?._id === action.payload._id) state.currentRoom = action.payload;
    },
    channelDeleted: (state, action: PayloadAction<{ _id: string }>) => {
      state.rooms = state.rooms.filter(r => r._id !== action.payload._id);
      if (state.currentRoom?._id === action.payload._id) state.currentRoom = null;
    },
    userJoined: (state, action: PayloadAction<any>) => {
      const exists = state.participants.some(p => p._id === action.payload._id);
      if (!exists) state.participants.push(action.payload);
    },
    userLeft: (state, action: PayloadAction<{ userId: string }>) => {
      state.participants = state.participants.filter(p => p._id !== action.payload.userId);
      state.speakingUsers = state.speakingUsers.filter(id => id !== action.payload.userId);
      state.raisedHands = state.raisedHands.filter(id => id !== action.payload.userId);
    },
    userMuted: (state, action: PayloadAction<{ userId: string; muted: boolean }>) => {
      const p = state.participants.find(p => p._id === action.payload.userId);
      if (p) p.muted = action.payload.muted;
    },
    handRaised: (state, action: PayloadAction<{ userId: string }>) => {
      if (!state.raisedHands.includes(action.payload.userId)) {
        state.raisedHands.push(action.payload.userId);
      }
    },
    handLowered: (state, action: PayloadAction<{ userId: string }>) => {
      state.raisedHands = state.raisedHands.filter(id => id !== action.payload.userId);
    },
    speakingStatus: (state, action: PayloadAction<{ userId: string; isSpeaking: boolean }>) => {
      const { userId, isSpeaking } = action.payload;
      if (isSpeaking) {
        if (!state.speakingUsers.includes(userId)) state.speakingUsers.push(userId);
      } else {
        state.speakingUsers = state.speakingUsers.filter(id => id !== userId);
      }
    },
    recordingStarted: (state) => { state.isRecording = true; },
    recordingStopped: (state) => { state.isRecording = false; },
    screenShareStatus: (state, action: PayloadAction<{ isSharing: boolean }>) => {
      state.isScreenSharing = action.payload.isSharing;
    },
  },
  extraReducers: (builder) => {
    builder
      // Fetch voice rooms
      .addCase(fetchVoiceRooms.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchVoiceRooms.fulfilled, (state, action) => {
        state.isLoading = false;
        state.rooms = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchVoiceRooms.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      // Fetch bookmarks
      .addCase(fetchVoiceChannelBookmarks.pending, (state) => {
        state.bookmarksLoading = true;
        state.bookmarksError = null;
      })
      .addCase(fetchVoiceChannelBookmarks.fulfilled, (state, action) => {
        state.bookmarksLoading = false;
        state.bookmarks = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchVoiceChannelBookmarks.rejected, (state, action) => {
        state.bookmarksLoading = false;
        state.bookmarksError = action.payload as string;
      })
      // Add bookmark
      .addCase(addVoiceChannelBookmark.fulfilled, (state, action) => {
        // Optionally, you can add the new bookmark to the list if needed
        // state.bookmarks.unshift(action.payload);
      })
      // Remove bookmark
      .addCase(removeVoiceChannelBookmark.fulfilled, (state, action) => {
        state.bookmarks = state.bookmarks.filter(
          (b: any) => String(b.channelId || b.channel?._id || b._id || b.id) !== String(action.payload)
        );
      })
      .addCase(removeVoiceChannelBookmark.rejected, (state, action) => {
        // Error handled in the thunk, but we can set state if needed
        // state.bookmarksError = action.payload as string;
      });
  },
});

export const {
  setCurrentRoom, leaveRoom,
  channelCreated, channelUpdated, channelDeleted,
  userJoined, userLeft, userMuted,
  handRaised, handLowered, speakingStatus,
  recordingStarted, recordingStopped, screenShareStatus,
} = voiceSlice.actions;
export default voiceSlice.reducer;
