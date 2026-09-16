import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { meetingsApi } from '../../api/domains/meetings.api';

interface BreakoutRoom {
  id: string;
  meetingId: string;
  name: string;
  hostId?: string;
  participantCount?: number;
  createdAt?: string;
}

interface MeetingsState {
  breakoutRooms: BreakoutRoom[];
  currentBreakoutRoom: string | null;
  loading: boolean;
  error: string | null;
}

const initialState: MeetingsState = {
  breakoutRooms: [],
  currentBreakoutRoom: null,
  loading: false,
  error: null
};

// Async thunks
export const fetchBreakoutRooms = createAsyncThunk(
  'meetings/fetchBreakoutRooms',
  async (meetingId: string, { rejectWithValue }) => {
    try {
      const response = await meetingsApi.fetchBreakoutRooms(meetingId);
      return response;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to fetch breakout rooms');
    }
  }
);

export const createBreakoutRoom = createAsyncThunk(
  'meetings/createBreakoutRoom',
  async (data: { meetingId: string; name: string; hostId?: string }, { rejectWithValue }) => {
    try {
      const response = await meetingsApi.createBreakoutRoom(data);
      return response;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to create breakout room');
    }
  }
);

export const joinBreakoutRoom = createAsyncThunk(
  'meetings/joinBreakoutRoom',
  async (data: { meetingId: string; breakoutRoomId: string; userId?: string }, { rejectWithValue }) => {
    try {
      const response = await meetingsApi.joinBreakoutRoom(data);
      return response;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to join breakout room');
    }
  }
);

export const leaveBreakoutRoom = createAsyncThunk(
  'meetings/leaveBreakoutRoom',
  async (data: { breakoutRoomId: string; userId?: string }, { rejectWithValue }) => {
    try {
      const response = await meetingsApi.leaveBreakoutRoom(data);
      return response;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to leave breakout room');
    }
  }
);

export const endBreakoutRoom = createAsyncThunk(
  'meetings/endBreakoutRoom',
  async (data: { meetingId: string; breakoutRoomId: string }, { rejectWithValue }) => {
    try {
      const response = await meetingsApi.endBreakoutRoom(data.meetingId, data.breakoutRoomId);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to end breakout room');
    }
  }
);

const meetingsSlice = createSlice({
  name: 'meetings',
  initialState,
  reducers: {
    setCurrentBreakoutRoom: (state, action: PayloadAction<string | null>) => {
      state.currentBreakoutRoom = action.payload;
    },
    addBreakoutRoom: (state, action: PayloadAction<BreakoutRoom>) => {
      state.breakoutRooms.push(action.payload);
    },
    removeBreakoutRoom: (state, action: PayloadAction<string>) => {
      state.breakoutRooms = state.breakoutRooms.filter(room => room.id !== action.payload);
    },
    updateBreakoutRoomParticipants: (state, action: PayloadAction<{ 
      roomId: string; 
      userId: string; 
      action: 'add' | 'remove' 
    }>) => {
      const room = state.breakoutRooms.find(r => r.id === action.payload.roomId);
      if (room) {
        if (action.payload.action === 'add') {
          room.participantCount += 1;
        } else {
          room.participantCount = Math.max(0, room.participantCount - 1);
        }
      }
    }
  },
  extraReducers: (builder) => {
    builder
      // Fetch breakout rooms
      .addCase(fetchBreakoutRooms.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchBreakoutRooms.fulfilled, (state, action) => {
        state.loading = false;
        state.breakoutRooms = action.payload;
      })
      .addCase(fetchBreakoutRooms.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Create breakout room
      .addCase(createBreakoutRoom.pending, (state) => {
        state.loading = true;
      })
      .addCase(createBreakoutRoom.fulfilled, (state, action) => {
        state.loading = false;
        state.breakoutRooms.push(action.payload);
      })
      .addCase(createBreakoutRoom.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Join breakout room
      .addCase(joinBreakoutRoom.pending, (state) => {
        state.loading = true;
      })
      .addCase(joinBreakoutRoom.fulfilled, (state, action) => {
        state.loading = false;
        // Update participant count for the joined room
        const room = state.breakoutRooms.find(r => r.id === action.payload.breakoutRoomId);
        if (room) {
          room.participantCount += 1;
        }
      })
      .addCase(joinBreakoutRoom.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Leave breakout room
      .addCase(leaveBreakoutRoom.pending, (state) => {
        state.loading = true;
      })
      .addCase(leaveBreakoutRoom.fulfilled, (state, action) => {
        state.loading = false;
        // Update participant count for the left room
        const room = state.breakoutRooms.find(r => r.id === action.payload.breakoutRoomId);
        if (room) {
          room.participantCount = Math.max(0, room.participantCount - 1);
        }
      })
      .addCase(leaveBreakoutRoom.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // End breakout room
      .addCase(endBreakoutRoom.pending, (state) => {
        state.loading = true;
      })
      .addCase(endBreakoutRoom.fulfilled, (state, action) => {
        state.loading = false;
        state.breakoutRooms = state.breakoutRooms.filter(
          room => room.id !== action.payload.breakoutRoomId
        );
        // If we were in the ended room, set current to null
        if (state.currentBreakoutRoom === action.payload.breakoutRoomId) {
          state.currentBreakoutRoom = null;
        }
      })
      .addCase(endBreakoutRoom.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  }
});

export const { 
  setCurrentBreakoutRoom,
  addBreakoutRoom,
  removeBreakoutRoom,
  updateBreakoutRoomParticipants
} = meetingsSlice.actions;

export default meetingsSlice.reducer;