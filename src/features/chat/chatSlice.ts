import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface Message {
  _id: string;
  chat: string;
  sender: string;
  content: string;
  createdAt: string;
  isEdited?: boolean;
  reactions?: Array<{ user: string; emoji: string }>;
}

interface ChatState {
  conversations: any[];
  activeChatId: string | null;
  messagesByChat: Record<string, Message[]>;
  isLoading: boolean;
  error: string | null;
}

const initialState: ChatState = {
  conversations: [],
  activeChatId: null,
  messagesByChat: {},
  isLoading: false,
  error: null,
};

export const fetchConversations = createAsyncThunk(
  'chat/fetchConversations',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.CHAT.CONVERSATIONS);
      return response.data.data;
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
      return { chatId, messages: response.data.data };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch messages');
    }
  }
);

export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async (messageData: { chatId: string; content: string }, { rejectWithValue }) => {
    try {
      const response = await axiosClient.post(ENDPOINTS.CHAT.SEND, messageData);
      return response.data.data;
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
    messageReceived: (state, action: PayloadAction<Message>) => {
      const msg = action.payload;
      if (!state.messagesByChat[msg.chat]) {
        state.messagesByChat[msg.chat] = [];
      }
      state.messagesByChat[msg.chat].push(msg);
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
      });
  },
});

export const {
  setActiveChat,
  messageReceived,
  reactionUpdated,
  messageEdited,
  messageDeleted,
} = chatSlice.actions;
export default chatSlice.reducer;

