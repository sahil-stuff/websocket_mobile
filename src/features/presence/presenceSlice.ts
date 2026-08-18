import { createSlice, PayloadAction } from '@reduxjs/toolkit';

type UserStatus = 'online' | 'away' | 'busy' | 'offline';

interface PresenceState {
  onlineUsers: Record<string, UserStatus>;
  lastSeen: Record<string, string>;
  /** @deprecated use onlineUsers */
  activeUsers: Record<string, { status: string; lastSeen?: string }>;
}

const initialState: PresenceState = {
  onlineUsers: {},
  lastSeen: {},
  activeUsers: {},
};

export const presenceSlice = createSlice({
  name: 'presence',
  initialState,
  reducers: {
    setUserOnline: (state, action: PayloadAction<{ userId: string }>) => {
      state.onlineUsers[action.payload.userId] = 'online';
      state.activeUsers[action.payload.userId] = { status: 'online' };
    },
    setUserOffline: (state, action: PayloadAction<{ userId: string; lastSeen?: string }>) => {
      state.onlineUsers[action.payload.userId] = 'offline';
      if (action.payload.lastSeen) {
        state.lastSeen[action.payload.userId] = action.payload.lastSeen;
      }
      state.activeUsers[action.payload.userId] = { status: 'offline', lastSeen: action.payload.lastSeen };
    },
    setPresenceList: (state, action: PayloadAction<Array<{ userId: string; status: UserStatus; lastSeen?: string }>>) => {
      action.payload.forEach(f => {
        state.onlineUsers[f.userId] = f.status;
        if (f.lastSeen) state.lastSeen[f.userId] = f.lastSeen;
        state.activeUsers[f.userId] = { status: f.status, lastSeen: f.lastSeen };
      });
    },
    updateUserStatus: (state, action: PayloadAction<{ userId: string; status: UserStatus }>) => {
      state.onlineUsers[action.payload.userId] = action.payload.status;
      state.activeUsers[action.payload.userId] = { status: action.payload.status };
    },
    // backward-compat aliases
    userOnline: (state, action: PayloadAction<{ userId: string; timestamp?: string }>) => {
      state.onlineUsers[action.payload.userId] = 'online';
      state.activeUsers[action.payload.userId] = { status: 'online' };
    },
    userOffline: (state, action: PayloadAction<{ userId: string; lastSeen?: string }>) => {
      state.onlineUsers[action.payload.userId] = 'offline';
      state.activeUsers[action.payload.userId] = { status: 'offline', lastSeen: action.payload.lastSeen };
    },
    friendsListUpdated: (state, action: PayloadAction<{ friends: Array<{ userId: string; status: string; lastSeen?: string }> }>) => {
      if (action.payload.friends) {
        action.payload.friends.forEach(f => {
          state.onlineUsers[f.userId] = f.status as UserStatus;
          state.activeUsers[f.userId] = { status: f.status, lastSeen: f.lastSeen };
        });
      }
    },
  },
});

export const {
  setUserOnline, setUserOffline, setPresenceList, updateUserStatus,
  userOnline, userOffline, friendsListUpdated,
} = presenceSlice.actions;
export default presenceSlice.reducer;
