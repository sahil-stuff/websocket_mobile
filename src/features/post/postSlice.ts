import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

export const fetchFeed = createAsyncThunk(
  'post/fetchFeed',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.POSTS.FEED);
      const data = response.data.data || response.data;
      return data.posts || data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch feed');
    }
  }
);

export const createPost = createAsyncThunk(
  'post/createPost',
  async (postData: any, { rejectWithValue }) => {
    try {
      const response = await axiosClient.post(ENDPOINTS.POSTS.CREATE, postData);
      return response.data.data || response.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to create post');
    }
  }
);

export const toggleLike = createAsyncThunk(
  'post/toggleLike',
  async (postId: string, { rejectWithValue }) => {
    try {
      const response = await axiosClient.post(ENDPOINTS.POSTS.LIKE(postId));
      // Return both the postId and updated post so the reducer can patch in-place
      const updatedPost = response.data.data || response.data;
      return { postId, updatedPost };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to toggle like');
    }
  }
);

interface PostState {
  feed: any[];
  isLoading: boolean;
  error: string | null;
}

const initialState: PostState = {
  feed: [],
  isLoading: false,
  error: null,
};

export const postSlice = createSlice({
  name: 'post',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchFeed.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchFeed.fulfilled, (state, action) => {
        state.isLoading = false;
        state.feed = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchFeed.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(createPost.fulfilled, (state, action) => {
        const newPost = action.payload?.post || action.payload;
        if (newPost) {
          state.feed = [newPost, ...state.feed];
        }
      })
      // Optimistic in-place update: patch the liked post without reloading the whole feed
      .addCase(toggleLike.fulfilled, (state, action) => {
        const { postId, updatedPost } = action.payload as { postId: string; updatedPost: any };
        if (updatedPost) {
          const idx = state.feed.findIndex((p: any) => (p._id || p.id) === postId);
          if (idx !== -1) {
            state.feed[idx] = { ...state.feed[idx], ...updatedPost };
          }
        }
      });
  },
});

export default postSlice.reducer;
