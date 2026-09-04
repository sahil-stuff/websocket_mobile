import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchGroups = createAsyncThunk(
  'groups/fetchGroups',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.LIST);
      return res.data?.data?.groups || res.data?.groups || res.data?.data || res.data || [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch groups');
    }
  }
);

export const fetchGroupDetail = createAsyncThunk(
  'groups/fetchDetail',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.DETAIL(id));
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch group');
    }
  }
);

export const fetchGroupMessages = createAsyncThunk(
  'groups/fetchMessages',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.MESSAGES(id));
      return { groupId: id, messages: res.data?.data || res.data || [] };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch messages');
    }
  }
);

export const createGroup = createAsyncThunk(
  'groups/create',
  async (payload: { name: string; description?: string; members?: string[] }, { rejectWithValue }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.GROUPS.CREATE, payload);
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to create group');
    }
  }
);

export const joinGroup = createAsyncThunk(
  'groups/join',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.GROUPS.JOIN(id));
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to join group');
    }
  }
);

export const sendGroupMessage = createAsyncThunk(
  'groups/sendMessage',
  async ({ groupId, content, type = 'text' }: { groupId: string; content: string; type?: string }, { rejectWithValue }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.GROUPS.SEND_MESSAGE(groupId), { content, type });
      return { groupId, message: res.data?.data || res.data };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to send message');
    }
  }
);

interface GroupState {
  groups: any[];
  currentGroup: any | null;
  messages: Record<string, any[]>;
  typingUsers: Record<string, string[]>;
  isLoading: boolean;
  error: string | null;
}

const initialState: GroupState = {
  groups: [],
  currentGroup: null,
  messages: {},
  typingUsers: {},
  isLoading: false,
  error: null,
};

const groupSlice = createSlice({
  name: 'groups',
  initialState,
  reducers: {
    messageReceived: (state, action: PayloadAction<any>) => {
      const { groupId, message } = action.payload;
      if (!state.messages[groupId]) state.messages[groupId] = [];
      const exists = state.messages[groupId].some(m => m._id === message._id);
      if (!exists) state.messages[groupId].push(message);
    },
    messageEdited: (state, action: PayloadAction<{ groupId: string; message: any }>) => {
      const { groupId, message } = action.payload;
      if (state.messages[groupId]) {
        const idx = state.messages[groupId].findIndex(m => m._id === message._id);
        if (idx !== -1) state.messages[groupId][idx] = message;
      }
    },
    messageDeleted: (state, action: PayloadAction<{ groupId: string; messageId: string }>) => {
      const { groupId, messageId } = action.payload;
      if (state.messages[groupId]) {
        state.messages[groupId] = state.messages[groupId].filter(m => m._id !== messageId);
      }
    },
    messageReaction: (state, action: PayloadAction<{ groupId: string; messageId: string; reactions: any[] }>) => {
      const { groupId, messageId, reactions } = action.payload;
      if (state.messages[groupId]) {
        const msg = state.messages[groupId].find(m => m._id === messageId);
        if (msg) msg.reactions = reactions;
      }
    },
    userTyping: (state, action: PayloadAction<{ groupId: string; userId: string; isTyping: boolean }>) => {
      const { groupId, userId, isTyping } = action.payload;
      if (!state.typingUsers[groupId]) state.typingUsers[groupId] = [];
      if (isTyping) {
        if (!state.typingUsers[groupId].includes(userId)) {
          state.typingUsers[groupId].push(userId);
        }
      } else {
        state.typingUsers[groupId] = state.typingUsers[groupId].filter(id => id !== userId);
      }
    },
    groupUpdated: (state, action: PayloadAction<any>) => {
      const idx = state.groups.findIndex(g => g._id === action.payload._id);
      if (idx !== -1) state.groups[idx] = action.payload;
      if (state.currentGroup?._id === action.payload._id) state.currentGroup = action.payload;
    },
    memberAdded: (state, action: PayloadAction<{ groupId: string; member: any }>) => {
      if (state.currentGroup?._id === action.payload.groupId) {
        state.currentGroup.members = [...(state.currentGroup.members || []), action.payload.member];
      }
    },
    memberRemoved: (state, action: PayloadAction<{ groupId: string; userId: string }>) => {
      if (state.currentGroup?._id === action.payload.groupId) {
        state.currentGroup.members = (state.currentGroup.members || []).filter(
          (m: any) => (m._id || m.userId) !== action.payload.userId
        );
      }
    },
    memberOnline: (state, action: PayloadAction<{ groupId: string; userId: string }>) => {
      if (state.currentGroup?._id === action.payload.groupId) {
        const member = (state.currentGroup.members || []).find(
          (m: any) => (m._id || m.userId) === action.payload.userId
        );
        if (member) member.isOnline = true;
      }
    },
    memberOffline: (state, action: PayloadAction<{ groupId: string; userId: string }>) => {
      if (state.currentGroup?._id === action.payload.groupId) {
        const member = (state.currentGroup.members || []).find(
          (m: any) => (m._id || m.userId) === action.payload.userId
        );
        if (member) member.isOnline = false;
      }
    },
    callIncoming: (state, action: PayloadAction<any>) => {
      // surface via notifications slice; store call info here for UI
      state.currentGroup = { ...state.currentGroup, incomingCall: action.payload };
    },
    callEnded: (state) => {
      if (state.currentGroup) delete state.currentGroup.incomingCall;
    },
    clearCurrentGroup: (state) => {
      state.currentGroup = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchGroups.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchGroups.fulfilled, (state, action) => {
        state.isLoading = false;
        state.groups = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchGroups.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchGroupDetail.fulfilled, (state, action) => {
        state.currentGroup = action.payload;
      })
      .addCase(fetchGroupMessages.fulfilled, (state, action) => {
        state.messages[action.payload.groupId] = action.payload.messages;
      })
      .addCase(createGroup.fulfilled, (state, action) => {
        if (action.payload) state.groups.unshift(action.payload);
      })
      .addCase(sendGroupMessage.fulfilled, (state, action) => {
        const { groupId, message } = action.payload;
        if (!state.messages[groupId]) state.messages[groupId] = [];
        const exists = state.messages[groupId].some(m => m._id === message._id);
        if (!exists) state.messages[groupId].push(message);
      });
  },
});

export const {
  messageReceived, messageEdited, messageDeleted, messageReaction,
  userTyping, groupUpdated, memberAdded, memberRemoved,
  memberOnline, memberOffline, callIncoming, callEnded, clearCurrentGroup,
} = groupSlice.actions;
export default groupSlice.reducer;
