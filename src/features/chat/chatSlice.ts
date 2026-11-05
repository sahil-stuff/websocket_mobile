import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { getLocalMessages, saveLocalMessage } from '../../core/storage/database';

interface Message {
  _id: string;
  id?: string;
  clientMessageId?: string;
  serverMessageId?: string;
  chat: string;
  sender: string | any;
  content: string;
  type?: string;
  mediaUrl?: string;
  status?: string;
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

import { getFeatureFlag } from '../../core/config/featureFlags';
import { getLocalChatMessages } from '../../services/localChatHistoryService';
import { chatMigrationCoordinator } from '../../services/chatMigrationCoordinator';

export const fetchMessages = createAsyncThunk(
  'chat/fetchMessages',
  async (chatId: string, { rejectWithValue }) => {
    try {
      // 1. Controlled Feature-Flagged Local SQLite Read
      if (getFeatureFlag('USE_LOCAL_CHAT_HISTORY')) {
        const localRes = await getLocalChatMessages(chatId);
        if (localRes.status === 'LOCAL_SUCCESS' || localRes.status === 'LOCAL_EMPTY') {
          return { chatId, messages: localRes.messages, source: 'SQLITE', status: localRes.status };
        }
        console.log(`[chatSlice] Local SQLite read status '${localRes.status}' (${localRes.reason}). Falling back to network.`);
      }

      // 2. Standard Network API Read from MongoDB
      const response = await axiosClient.get(ENDPOINTS.CHAT.MESSAGES(chatId));
      const msgs = response.data?.data?.messages || response.data?.messages || response.data?.data || response.data || [];
      const messagesList = Array.isArray(msgs) ? msgs : [];

      // 3. Cache received network messages to local SQLite database for future offline access
      for (const m of messagesList) {
        if (m._id || m.id) {
          saveLocalMessage({
            id: m._id || m.id,
            chatId: chatId,
            senderId: typeof m.sender === 'object' ? (m.sender._id || m.sender.id) : m.sender,
            content: m.content || '',
            type: m.type || 'text',
            mediaUrl: m.mediaUrl || m.fileUrl || '',
            status: 'delivered',
            timestamp: new Date(m.createdAt || Date.now()).getTime(),
          }).catch(() => {});
        }
      }

      return { chatId, messages: messagesList, source: 'API' };
    } catch (err: any) {
      // 4. Fallback to local client SQLite database if network request fails
      try {
        const localMsgs = await getLocalMessages(chatId);
        if (localMsgs && localMsgs.length > 0) {
          const formatted = localMsgs.map((lm) => ({
            _id: lm.id,
            chat: lm.chatId,
            sender: lm.senderId,
            content: lm.content,
            type: lm.type,
            mediaUrl: lm.mediaUrl,
            status: lm.status,
            createdAt: new Date(lm.timestamp).toISOString(),
          }));
          return { chatId, messages: formatted, source: 'SQLITE_FALLBACK' };
        }
      } catch (dbErr) {
        console.warn('[chatSlice] SQLite fallback error:', dbErr);
      }

      return rejectWithValue(err.response?.data?.message || 'Failed to fetch messages');
    }
  }
);

import { saveOutboundMessageAtomic } from '../../core/storage/database';
import { outboxService } from '../../services/outboxService';

export function generateClientMessageId(): string {
  const timestamp = Date.now().toString(36);
  const randomStr = Math.random().toString(36).substring(2, 9);
  return `msg_${timestamp}_${randomStr}`;
}

export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async (
    messageData: {
      chatId: string;
      senderId?: string;
      content?: string;
      replyTo?: string;
      fileUrl?: string;
      mediaUrl?: string;
      mediaId?: string;
      contentHash?: string;
      type?: string;
      attachments?: any[];
      clientMessageId?: string;
    },
    { getState, dispatch, rejectWithValue }
  ) => {
    try {
      const state: any = getState();
      const currentUserId = messageData.senderId || state?.auth?.user?._id || state?.auth?.user?.id || 'current_user';
      const file = messageData.mediaUrl || messageData.fileUrl;
      const isLocalFile = file && (file.startsWith('file://') || file.includes('AppStorage') || file.startsWith('/'));
      const clientMessageId = messageData.clientMessageId || generateClientMessageId();

      const payload = {
        clientMessageId,
        chatId: messageData.chatId,
        content: messageData.content || '',
        replyTo: messageData.replyTo,
        type: messageData.type || (file ? 'image' : 'text'),
        localMediaUri: isLocalFile ? file : undefined,
        mediaId: messageData.mediaId,
        contentHash: messageData.contentHash,
        mediaUrl: messageData.mediaId ? `/api/v1/media/${messageData.mediaId}` : (!isLocalFile ? file : undefined),
        attachments: messageData.attachments || (file ? [{ url: isLocalFile ? file : (messageData.mediaId ? `/api/v1/media/${messageData.mediaId}` : file), type: messageData.type || 'image' }] : undefined)
      };

      const now = Date.now();
      const localMsg: any = {
        id: clientMessageId,
        chatId: messageData.chatId,
        senderId: currentUserId,
        content: messageData.content || '',
        type: payload.type,
        mediaUrl: payload.mediaUrl || (isLocalFile ? file : ''),
        localMediaUri: isLocalFile ? file : undefined,
        mediaId: messageData.mediaId,
        contentHash: messageData.contentHash,
        mediaUploadStatus: isLocalFile ? 'PENDING' : 'NONE',
        status: 'LOCAL_PENDING' as const,
        timestamp: now
      };

      // 1. Atomic Local SQLite Save (messages + message_outbox)
      await saveOutboundMessageAtomic(localMsg, payload);

      // 2. Immediate UI update
      const uiMessage = {
        _id: clientMessageId,
        clientMessageId,
        chat: messageData.chatId,
        sender: currentUserId,
        content: messageData.content || '',
        type: payload.type,
        mediaUrl: file || payload.mediaUrl,
        localMediaUri: isLocalFile ? file : undefined,
        mediaId: messageData.mediaId,
        status: 'LOCAL_PENDING',
        createdAt: new Date(now).toISOString()
      };

      dispatch(chatSlice.actions.messageReceived({ chatId: messageData.chatId, message: uiMessage }));

      // 3. Trigger outbox delivery processor in background
      outboxService.processOutbox().catch((err) => console.warn('[chatSlice] Outbox process warning:', err));

      return uiMessage;
    } catch (err: any) {
      console.error('[chatSlice] Error in local-first sendMessage:', err);
      return rejectWithValue(err.message || 'Failed to persist local outbound message');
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
      const msgId = msg._id || msg.id || msg.clientMessageId;
      
      if (!state.messagesByChat[chatId]) {
        state.messagesByChat[chatId] = [];
      }
      
      // Prevent duplicates just in case
      const exists = state.messagesByChat[chatId].find((m: any) => 
        (m._id && m._id === msgId) || 
        (m.clientMessageId && m.clientMessageId === msg.clientMessageId)
      );
      if (!exists) {
        state.messagesByChat[chatId].push({ ...msg, _id: msgId });
      } else {
        // Update existing message properties (e.g. serverMessageId, status)
        Object.assign(exists, msg);
      }
    },
    messageStatusUpdated: (
      state,
      action: PayloadAction<{ messageId: string; chatId: string; status: string; serverMessageId?: string; error?: string }>
    ) => {
      const { messageId, chatId, status, serverMessageId } = action.payload;
      const chatMessages = state.messagesByChat[chatId];
      if (chatMessages) {
        const msg = chatMessages.find((m: any) => 
          m._id === messageId || 
          m.clientMessageId === messageId || 
          (serverMessageId && m._id === serverMessageId)
        );
        if (msg) {
          msg.status = status;
          if (serverMessageId) {
            msg.serverMessageId = serverMessageId;
          }
        }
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
        if (Array.isArray(action.payload)) {
          const eligibleIds = action.payload.map((c: any) => c._id || c.id).filter(Boolean);
          chatMigrationCoordinator.enqueueChats(eligibleIds).catch((err) => {
            console.warn('[chatSlice] Error triggering migration coordinator:', err);
          });
        }
      })
      .addCase(fetchConversations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        const { chatId, messages } = action.payload;
        const existing = state.messagesByChat[chatId] || [];

        const map = new Map<string, any>();
        for (const m of messages) {
          if (m && (m._id || m.id)) {
            const id = m._id || m.id;
            map.set(id, { ...m, _id: id });
          }
        }
        for (const m of existing) {
          if (m && (m._id || m.id)) {
            const id = m._id || m.id;
            if (!map.has(id)) {
              map.set(id, { ...m, _id: id });
            }
          }
        }

        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(a.createdAt || a.timestamp || 0).getTime() - new Date(b.createdAt || b.timestamp || 0).getTime()
        );

        state.messagesByChat[chatId] = merged;
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        const payload: any = action.payload;
        const msg = payload.message || payload;
        const chatId = msg.chat;
        if (!state.messagesByChat[chatId]) {
          state.messagesByChat[chatId] = [];
        }
        const exists = state.messagesByChat[chatId].find((m: any) => m._id === msg._id || m.clientMessageId === msg.clientMessageId);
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

