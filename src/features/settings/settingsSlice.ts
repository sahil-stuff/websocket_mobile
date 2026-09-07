import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchSettings = createAsyncThunk(
  'settings/fetch',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.USERS.SETTINGS);
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch settings');
    }
  }
);

export const updateAccountSettings = createAsyncThunk(
  'settings/updateAccount',
  async (payload: Record<string, any>, { rejectWithValue }) => {
    try {
      const res = await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, { account: payload });
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to update account settings');
    }
  }
);

export const updatePrivacySettings = createAsyncThunk(
  'settings/updatePrivacy',
  async (payload: Record<string, any>, { rejectWithValue }) => {
    try {
      const res = await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, { privacySettings: payload });
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to update privacy settings');
    }
  }
);

export const updateNotificationSettings = createAsyncThunk(
  'settings/updateNotifications',
  async (payload: Record<string, any>, { rejectWithValue }) => {
    try {
      const res = await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, { notificationSettings: payload });
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to update notification settings');
    }
  }
);

export const updateAppearanceSettings = createAsyncThunk(
  'settings/updateAppearance',
  async (payload: Record<string, any>, { rejectWithValue }) => {
    try {
      const res = await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, { preferences: payload });
      return res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to update appearance settings');
    }
  }
);

interface SettingsState {
  data: Record<string, any>;
  isLoading: boolean;
  error: string | null;
}

const initialState: SettingsState = {
  data: {},
  isLoading: false,
  error: null,
};

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    patchSettings: (state, action: PayloadAction<Record<string, any>>) => {
      state.data = { ...state.data, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    const handleFulfilled = (state: SettingsState, action: PayloadAction<any>) => {
      state.isLoading = false;
      if (action.payload) state.data = { ...state.data, ...action.payload };
    };
    builder
      .addCase(fetchSettings.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchSettings.fulfilled, handleFulfilled)
      .addCase(fetchSettings.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(updateAccountSettings.fulfilled, handleFulfilled)
      .addCase(updatePrivacySettings.fulfilled, handleFulfilled)
      .addCase(updateNotificationSettings.fulfilled, handleFulfilled)
      .addCase(updateAppearanceSettings.fulfilled, handleFulfilled);
  },
});

export const { patchSettings } = settingsSlice.actions;
export default settingsSlice.reducer;
