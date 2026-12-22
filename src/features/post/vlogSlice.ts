import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchVlogs = createAsyncThunk(
  'vlog/fetchVlogs',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.VLOGS.FEED);
      const raw = response.data?.data ?? response.data;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.vlogs)) return raw.vlogs;
      if (Array.isArray(response.data?.vlogs)) return response.data.vlogs;
      return [];
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch vlogs');
    }
  }
);

interface VlogState {
  vlogs: any[];
  isLoading: boolean;
  error: string | null;
}

const initialState: VlogState = {
  vlogs: [],
  isLoading: false,
  error: null,
};

export const vlogSlice = createSlice({
  name: 'vlog',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchVlogs.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchVlogs.fulfilled, (state, action) => {
        state.isLoading = false;
        state.vlogs = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchVlogs.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });
  },
});

export default vlogSlice.reducer;
