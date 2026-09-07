import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface Message {
  _id: string;
  chat: string;
  sender: string | any;
  content: string;
  createdAt: string;
  isEdited?: boolean;
  reactions?: { user: string | any; emoji: string }[];
  replyTo?: any;
  read?: boolean;
}

interface ChatState {
  conversations: any[];
  activeChatId: string | null;
  messagesByChat: Record<string, Message[]>;
  typingStatus: Record<string, { isTyping: boolean, userName: string }>;
  isLoading: boolean;
  error: string | null;
}

const initialState: ChatState = {
  conversations: [],
  activeChatId: null,
  messagesByChat: {},
  typingStatus: {},
  isLoading: false,
  error: null,
};

export const fetchConversations = createAsyncThunk(
  'chat/fetchConversations',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.CHAT.CONVERSATIONS);
      const payload = response.data?.data?.conversations || response.data?.conversations || response.data?.data || response.data || [];
      return Array.isArray(payload) ? payload : [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch conversations');
    }
  }
);

export const fetchMessages = createAsyncThunk(
  'chat/fetchMessages',
  async (chatId: string, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.CHAT.MESSAGES(chatId));
      const msgs = response.data?.data?.messages || response.data?.messages || response.data?.data || response.data || [];
      return { chatId, messages: Array.isArray(msgs) ? msgs : [] };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch messages');
    }
  }
);

export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async (messageData: { chatId: string; content?: string; replyTo?: string; fileUrl?: string; mediaUrl?: string; type?: string; attachments?: any[] }, { rejectWithValue }) => {
    try {
      const file = messageData.mediaUrl || messageData.fileUrl;
      const payload = {
        chatId: messageData.chatId,
        content: messageData.content || '',
        replyTo: messageData.replyTo,
        type: messageData.type || (file ? 'image' : 'text'),
        mediaUrl: file,
        attachments: messageData.attachments || (file ? [{ url: file, type: messageData.type || 'image' }] : undefined)
      };
      const response = await axiosClient.post(ENDPOINTS.CHAT.SEND, payload);
      return response.data.data?.message || response.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to send message');
    }
  }
);

export const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    setActiveChat: (state, action: PayloadAction<string | null>) => {
      state.activeChatId = action.payload;
    },
    messageReceived: (state, action: PayloadAction<any>) => {
      // The socket emits `{ chatId, message }`, but sometimes we might pass just the message directly
      const msg = action.payload.message ? action.payload.message : action.payload;
      const chatId = action.payload.chatId || msg.chat;
      
      if (!state.messagesByChat[chatId]) {
        state.messagesByChat[chatId] = [];
      }
      
      // Prevent duplicates just in case
      const exists = state.messagesByChat[chatId].find((m: any) => m._id === msg._id);
      if (!exists) {
        state.messagesByChat[chatId].push(msg);
      }
    },
    reactionUpdated: (
      state,
      action: PayloadAction<{ messageId: string; chatId: string; reactions: any[] }>
    ) => {
      const { messageId, chatId, reactions } = action.payload;
      const chatMessages = state.messagesByChat[chatId];
      if (chatMessages) {
        const msg = chatMessages.find((m) => m._id === messageId);
        if (msg) {
          msg.reactions = reactions;
        }
      }
    },
    messageEdited: (
      state,
      action: PayloadAction<{ messageId: string; chatId: string; content: string }>
    ) => {
      const { messageId, chatId, content } = action.payload;
      const chatMessages = state.messagesByChat[chatId];
      if (chatMessages) {
        const msg = chatMessages.find((m) => m._id === messageId);
        if (msg) {
          msg.content = content;
          msg.isEdited = true;
        }
      }
    },
    messageDeleted: (
      state,
      action: PayloadAction<{ messageId: string; chatId: string }>
    ) => {
      const { messageId, chatId } = action.payload;
      if (state.messagesByChat[chatId]) {
        state.messagesByChat[chatId] = state.messagesByChat[chatId].filter(
          (m) => m._id !== messageId
        );
      }
    },
    userTyping: (
      state,
      action: PayloadAction<{ chatId: string; isTyping: boolean; userName?: string }>
    ) => {
      const { chatId, isTyping, userName } = action.payload;
      state.typingStatus[chatId] = { isTyping, userName: userName || 'Someone' };
    },
    messageRead: (
      state,
      action: PayloadAction<{ messageId: string; chatId: string; readAt?: string }>
    ) => {
      const { messageId, chatId } = action.payload;
      const chatMessages = state.messagesByChat[chatId];
      if (chatMessages) {
        const msg = chatMessages.find(m => m._id === messageId);
        if (msg) {
          msg.read = true;
        }
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchConversations.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchConversations.fulfilled, (state, action) => {
        state.isLoading = false;
        state.conversations = action.payload;
      })
      .addCase(fetchConversations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        state.messagesByChat[action.payload.chatId] = action.payload.messages;
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        const msg = action.payload.message || action.payload;
        const chatId = msg.chat;
        if (!state.messagesByChat[chatId]) {
          state.messagesByChat[chatId] = [];
        }
        const exists = state.messagesByChat[chatId].find((m: any) => m._id === msg._id);
        if (!exists) {
          state.messagesByChat[chatId].push(msg);
        }
      });
  },
});

export const {
  setActiveChat,
  messageReceived,
  reactionUpdated,
  messageEdited,
  messageDeleted,
  userTyping,
  messageRead,
} = chatSlice.actions;
export default chatSlice.reducer;

