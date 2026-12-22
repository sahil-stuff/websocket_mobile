import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchNotifications = createAsyncThunk(
  'notifications/fetch',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.NOTIFICATIONS.LIST);
      return res.data?.notifications || res.data?.data || (Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch notifications');
    }
  }
);

export const fetchUnreadCount = createAsyncThunk(
  'notifications/fetchUnreadCount',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
      return res.data?.count ?? res.data ?? 0;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch count');
    }
  }
);

export const markNotificationRead = createAsyncThunk(
  'notifications/markRead',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.put(ENDPOINTS.NOTIFICATIONS.MARK_READ(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to mark read');
    }
  }
);

export const markAllNotificationsRead = createAsyncThunk(
  'notifications/markAllRead',
  async (_, { rejectWithValue }) => {
    try {
      await axiosClient.put(ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ);
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to mark all read');
    }
  }
);

export const deleteNotification = createAsyncThunk(
  'notifications/delete',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.delete(ENDPOINTS.NOTIFICATIONS.DELETE(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to delete');
    }
  }
);

interface NotificationState {
  items: any[];
  unreadCount: number;
  isLoading: boolean;
  error: string | null;
}

const initialState: NotificationState = {
  items: [],
  unreadCount: 0,
  isLoading: false,
  error: null,
};

const notificationSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    push: (state, action: PayloadAction<any>) => {
      state.items.unshift(action.payload);
      state.unreadCount += 1;
    },
    // Support id || notificationId and handle notification:updated in place
    markRead: (state, action: PayloadAction<{ id?: string; notificationId?: string } | string>) => {
      const targetId = typeof action.payload === 'string'
        ? action.payload
        : (action.payload?.id || action.payload?.notificationId);
      if (!targetId) return;
      const item = state.items.find(n => n._id === targetId || n.id === targetId);
      if (item && !(item.isRead || item.read)) {
        item.isRead = true;
        item.read = true;
        state.unreadCount = Math.max(0, state.unreadCount - 1);
      }
    },
    updated: (state, action: PayloadAction<any>) => {
      const payload = action.payload || {};
      const targetId = payload.id || payload.notificationId || payload._id;
      if (!targetId) return;
      const item = state.items.find(n => n._id === targetId || n.id === targetId);
      if (item) {
        if (payload.message !== undefined) item.message = payload.message;
        if (payload.text !== undefined) item.text = payload.text;
        if (payload.status !== undefined) item.status = payload.status;
        if (payload.isRead !== undefined || payload.read !== undefined) {
          const wasRead = Boolean(item.isRead || item.read);
          const nowRead = Boolean(payload.isRead ?? payload.read);
          item.isRead = nowRead;
          item.read = nowRead;
          if (!wasRead && nowRead) {
            state.unreadCount = Math.max(0, state.unreadCount - 1);
          }
        }
      }
    },
    deleted: (state, action: PayloadAction<{ id?: string; notificationId?: string } | string>) => {
      const targetId = typeof action.payload === 'string'
        ? action.payload
        : (action.payload?.id || action.payload?.notificationId);
      if (!targetId) return;
      const removed = state.items.find(n => n._id === targetId || n.id === targetId);
      if (removed && !(removed.isRead || removed.read)) {
        state.unreadCount = Math.max(0, state.unreadCount - 1);
      }
      state.items = state.items.filter(n => n._id !== targetId && n.id !== targetId);
    },
    setUnreadCount: (state, action: PayloadAction<{ count: number }>) => {
      state.unreadCount = action.payload.count ?? 0;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotifications.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.isLoading = false;
        state.items = Array.isArray(action.payload) ? action.payload : [];
        state.unreadCount = state.items.filter(n => !(n.isRead || n.read)).length;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchUnreadCount.fulfilled, (state, action) => {
        state.unreadCount = action.payload;
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const item = state.items.find(n => n._id === action.payload || n.id === action.payload);
        if (item && !(item.isRead || item.read)) {
          item.isRead = true;
          item.read = true;
          state.unreadCount = Math.max(0, state.unreadCount - 1);
        }
      })
      .addCase(markAllNotificationsRead.fulfilled, (state) => {
        state.items.forEach(n => { n.isRead = true; n.read = true; });
        state.unreadCount = 0;
      })
      .addCase(deleteNotification.fulfilled, (state, action) => {
        const removed = state.items.find(n => n._id === action.payload || n.id === action.payload);
        if (removed && !(removed.isRead || removed.read)) {
          state.unreadCount = Math.max(0, state.unreadCount - 1);
        }
        state.items = state.items.filter(n => n._id !== action.payload && n.id !== action.payload);
      });
  },
});

export const { push, markRead, updated, deleted, setUnreadCount } = notificationSlice.actions;
export default notificationSlice.reducer;
