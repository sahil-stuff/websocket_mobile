import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

const unwrapStoriesResponse = (payload: any): any[] => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data?.stories)) return payload.data.stories;
  if (Array.isArray(payload?.stories)) return payload.stories;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

export const fetchStories = createAsyncThunk(
  'stories/fetch',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.STORIES.ACTIVE);
      return unwrapStoriesResponse(res.data);
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch stories');
    }
  }
);

export const fetchFriendStories = createAsyncThunk(
  'stories/fetchFriends',
  async (_, { rejectWithValue }) => {
    try {
      const res = await axiosClient.get(ENDPOINTS.STORIES.FRIENDS);
      return unwrapStoriesResponse(res.data);
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch friend stories');
    }
  }
);

export const createStory = createAsyncThunk(
  'stories/create',
  async (payload: FormData, { rejectWithValue }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.STORIES.CREATE, payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data?.data?.story || res.data?.story || res.data?.data || res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to create story');
    }
  }
);

export const viewStory = createAsyncThunk(
  'stories/view',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.post(ENDPOINTS.STORIES.VIEW(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to record view');
    }
  }
);

export const likeStory = createAsyncThunk(
  'stories/like',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.STORIES.LIKE(id));
      return { id, liked: res.data?.liked ?? true };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to like story');
    }
  }
);

export const deleteStory = createAsyncThunk(
  'stories/delete',
  async (id: string, { rejectWithValue }) => {
    try {
      await axiosClient.delete(ENDPOINTS.STORIES.DELETE(id));
      return id;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to delete story');
    }
  }
);

interface StoryState {
  stories: any[];
  friendStories: any[];
  isLoading: boolean;
  error: string | null;
}

const initialState: StoryState = {
  stories: [],
  friendStories: [],
  isLoading: false,
  error: null,
};

const storySlice = createSlice({
  name: 'stories',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchStories.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchStories.fulfilled, (state, action) => {
        state.isLoading = false;
        state.stories = unwrapStoriesResponse(action.payload);
      })
      .addCase(fetchStories.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchFriendStories.fulfilled, (state, action) => {
        state.friendStories = unwrapStoriesResponse(action.payload);
      })
      .addCase(createStory.fulfilled, (state, action) => {
        if (action.payload) state.stories.unshift(action.payload);
      })
      .addCase(deleteStory.fulfilled, (state, action) => {
        state.stories = state.stories.filter(s => s._id !== action.payload);
        state.friendStories = state.friendStories.filter(s => s._id !== action.payload);
      })
      .addCase(likeStory.fulfilled, (state, action) => {
        const story = state.stories.find(s => s._id === action.payload.id)
          || state.friendStories.find(s => s._id === action.payload.id);
        if (story) story.isLiked = action.payload.liked;
      });
  },
});

export default storySlice.reducer;
