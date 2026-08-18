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

interface VoiceState {
  rooms: any[];
  currentRoom: any | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: VoiceState = {
  rooms: [],
  currentRoom: null,
  isLoading: false,
  error: null,
};

export const voiceSlice = createSlice({
  name: 'voice',
  initialState,
  reducers: {
    setCurrentRoom: (state, action: PayloadAction<any>) => {
      state.currentRoom = action.payload;
    },
    leaveRoom: (state) => {
      state.currentRoom = null;
    }
  },
  extraReducers: (builder) => {
    builder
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
      });
  },
});

export const { setCurrentRoom, leaveRoom } = voiceSlice.actions;
export default voiceSlice.reducer;
