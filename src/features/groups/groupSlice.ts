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
      // Unwrap: backend may return { data: { group: {...} } } or { data: {...} }
      const payload = res.data?.data?.group || res.data?.data || res.data;
      return payload;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch group');
    }
  }
);

export const fetchGroupMembers = createAsyncThunk(
  'groups/fetchMembers',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.MEMBERS(id));
      // May return { data: { members: [...] } } or { data: [...] }
      const members = res.data?.data?.members || res.data?.members || res.data?.data || res.data || [];
      return { groupId: id, members: Array.isArray(members) ? members : [] };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch members');
    }
  }
);

export const fetchGroupMessages = createAsyncThunk(
  'groups/fetchMessages',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.MESSAGES(id));
      const msgs = res.data?.data?.messages || res.data?.data || res.data || [];
      return { groupId: id, messages: Array.isArray(msgs) ? msgs : [] };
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
      return res.data?.data?.group || res.data?.data || res.data;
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
  async (
    { groupId, content, type = 'text', replyTo, fileUrl }: { groupId: string; content: string; type?: string; replyTo?: string; fileUrl?: string },
    { rejectWithValue }
  ) => {
    try {
      const body: any = { content, type };
      if (replyTo) body.replyTo = replyTo;
      if (fileUrl) {
        body.fileUrl = fileUrl;
        body.attachments = [{ type: type === 'video' ? 'video' : 'image', url: fileUrl }];
      }
      const res = await axiosClient.post(ENDPOINTS.GROUPS.SEND_MESSAGE(groupId), body);
      const message = res.data?.data?.message || res.data?.data || res.data;
      return { groupId, message };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to send message');
    }
  }
);

export const initiateGroupCall = createAsyncThunk(
  'groups/initiateCall',
  async (
    { groupId, type }: { groupId: string; type: 'audio' | 'video' },
    { rejectWithValue }
  ) => {
    // The backend handles group calls ENTIRELY via socket events (group:call:initiate)
    // There is no REST endpoint — just emit via socket and listen for group:call:initiated
    return new Promise<{ groupId: string; type: 'audio' | 'video'; callId: string }>(
      (resolve, reject) => {
        const { socketClient } = require('../../core/socket/socketClient');
        const socket = socketClient.getSocket();
        if (!socket) {
          reject('Socket not connected. Please try again.');
          return;
        }

        // Listen for the initiated acknowledgement (one-time)
        const onInitiated = (data: any) => {
          if (data.groupId === groupId || !data.groupId) {
            socket.off('group:call:initiated', onInitiated);
            clearTimeout(timeout);
            resolve({ groupId, type, callId: data.callId || data.callID || 'local-' + Date.now() });
          }
        };
        socket.on('group:call:initiated', onInitiated);

        // Timeout fallback after 8s
        const timeout = setTimeout(() => {
          socket.off('group:call:initiated', onInitiated);
          // Still resolve with a local callId — call may work even without ack
          resolve({ groupId, type, callId: 'local-' + Date.now() });
        }, 8000);

        // Emit initiate event — backend rings all group members
        socket.emit('group:call:initiate', { groupId, callType: type });
      }
    );
  }
);

// ─── State ────────────────────────────────────────────────────────────────────

interface ActiveGroupCall {
  callId: string;
  groupId: string;
  type: 'audio' | 'video';
  participants: any[];
  status: 'connecting' | 'active' | 'ended';
}

interface GroupState {
  groups: any[];
  currentGroup: any | null;
  messages: Record<string, any[]>;
  typingUsers: Record<string, string[]>;
  isLoading: boolean;
  error: string | null;
  activeCall: ActiveGroupCall | null;
}

const initialState: GroupState = {
  groups: [],
  currentGroup: null,
  messages: {},
  typingUsers: {},
  isLoading: false,
  error: null,
  activeCall: null,
};

// ─── Slice ────────────────────────────────────────────────────────────────────

const groupSlice = createSlice({
  name: 'groups',
  initialState,
  reducers: {
    messageReceived: (state, action: PayloadAction<any>) => {
      // Normalize payload: { groupId, message } or flat message with .group field
      const groupId = action.payload.groupId || action.payload.group?._id || action.payload.group;
      const message = action.payload.message || action.payload;
      if (!groupId || !message?._id) return;
      if (!state.messages[groupId]) state.messages[groupId] = [];
      const exists = state.messages[groupId].some(m => m._id === message._id);
      if (!exists) state.messages[groupId].push(message);
    },
    messageEdited: (state, action: PayloadAction<{ groupId: string; message: any } | any>) => {
      const groupId = action.payload.groupId || action.payload.group?._id || action.payload.group;
      const message = action.payload.message || action.payload;
      if (!groupId || !state.messages[groupId]) return;
      const idx = state.messages[groupId].findIndex(m => m._id === message._id);
      if (idx !== -1) state.messages[groupId][idx] = { ...state.messages[groupId][idx], ...message };
    },
    messageDeleted: (state, action: PayloadAction<{ groupId: string; messageId: string } | any>) => {
      const groupId = action.payload.groupId || action.payload.group?._id || action.payload.group;
      const messageId = action.payload.messageId || action.payload._id;
      if (!groupId || !state.messages[groupId]) return;
      state.messages[groupId] = state.messages[groupId].filter(m => m._id !== messageId);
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
      const updated = action.payload?.group || action.payload;
      const idx = state.groups.findIndex(g => g._id === updated._id);
      if (idx !== -1) state.groups[idx] = { ...state.groups[idx], ...updated };
      if (state.currentGroup?._id === updated._id) state.currentGroup = { ...state.currentGroup, ...updated };
    },
    memberAdded: (state, action: PayloadAction<{ groupId: string; member: any }>) => {
      if (state.currentGroup?._id === action.payload.groupId) {
        const exists = (state.currentGroup.members || []).some(
          (m: any) => (m._id || m.userId) === (action.payload.member._id || action.payload.member.userId)
        );
        if (!exists) {
          state.currentGroup.members = [...(state.currentGroup.members || []), action.payload.member];
        }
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
      state.currentGroup = { ...state.currentGroup, incomingCall: action.payload };
    },
    callEnded: (state, action: PayloadAction<any>) => {
      if (state.currentGroup) delete state.currentGroup.incomingCall;
      if (state.activeCall && (!action.payload?.callId || state.activeCall.callId === action.payload?.callId)) {
        state.activeCall = null;
      }
    },
    callStarted: (state, action: PayloadAction<{ callId: string; groupId: string; type: 'audio' | 'video' }>) => {
      state.activeCall = {
        callId: action.payload.callId,
        groupId: action.payload.groupId,
        type: action.payload.type,
        participants: [],
        status: 'connecting',
      };
    },
    callUserJoined: (state, action: PayloadAction<{ callId: string; user: any }>) => {
      if (state.activeCall?.callId === action.payload.callId) {
        state.activeCall.status = 'active';
        const exists = state.activeCall.participants.some(p => p._id === action.payload.user._id);
        if (!exists) state.activeCall.participants.push(action.payload.user);
      }
    },
    callUserLeft: (state, action: PayloadAction<{ callId: string; userId: string }>) => {
      if (state.activeCall?.callId === action.payload.callId) {
        state.activeCall.participants = state.activeCall.participants.filter(
          p => p._id !== action.payload.userId
        );
      }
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
        const existingMembers = state.currentGroup?.members;
        state.currentGroup = {
          ...action.payload,
          members: existingMembers || action.payload?.members,
        };
      })
      .addCase(fetchGroupMembers.fulfilled, (state, action) => {
        const members = action.payload.members || [];
        if (state.currentGroup) {
          state.currentGroup = {
            ...state.currentGroup,
            members,
            memberCount: members.length || state.currentGroup.memberCount || 0,
          };
        } else {
          state.currentGroup = { members, memberCount: members.length };
        }
      })
      .addCase(fetchGroupMessages.fulfilled, (state, action) => {
        state.messages[action.payload.groupId] = action.payload.messages;
      })
      .addCase(createGroup.fulfilled, (state, action) => {
        if (action.payload) state.groups.unshift(action.payload);
      })
      .addCase(sendGroupMessage.fulfilled, (state, action) => {
        const { groupId, message } = action.payload;
        if (!message?._id) return;
        if (!state.messages[groupId]) state.messages[groupId] = [];
        const exists = state.messages[groupId].some(m => m._id === message._id);
        if (!exists) state.messages[groupId].push(message);
      })
      .addCase(initiateGroupCall.fulfilled, (state, action) => {
        const { groupId, type, callId } = action.payload;
        if (callId) {
          state.activeCall = { callId: String(callId), groupId, type, participants: [], status: 'connecting' };
        }
      });
  },
});

export const {
  messageReceived, messageEdited, messageDeleted, messageReaction,
  userTyping, groupUpdated, memberAdded, memberRemoved,
  memberOnline, memberOffline, callIncoming, callEnded,
  callStarted, callUserJoined, callUserLeft, clearCurrentGroup,
} = groupSlice.actions;
export default groupSlice.reducer;
