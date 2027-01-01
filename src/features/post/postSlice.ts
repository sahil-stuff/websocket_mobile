import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

import { saveAtomicJson, readJson } from '../../core/storage/fileManager';

export const fetchFeed = createAsyncThunk(
  'post/fetchFeed',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(`${ENDPOINTS.POSTS.FEED}?page=1&limit=15`);
      const data = response.data.data || response.data;
      const posts = Array.isArray(data.posts || data) ? (data.posts || data) : [];
      const hasMore = typeof data.hasMore === 'boolean' ? data.hasMore : posts.length >= 15;

      // Cache feed locally on device for offline viewing
      saveAtomicJson('posts/cached_feed.json', posts).catch(() => {});

      return { posts, hasMore };
    } catch (err: any) {
      // Try restoring local cached feed if network fails
      try {
        const cached = await readJson<any[]>('posts/cached_feed.json');
        if (cached && cached.length > 0) {
          return { posts: cached, hasMore: false };
        }
      } catch (cacheErr) {
        console.warn('[PostSlice] Cache restore failed:', cacheErr);
      }
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch feed');
    }
  }
);

export const fetchMoreFeed = createAsyncThunk(
  'post/fetchMoreFeed',
  async (page: number, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(`${ENDPOINTS.POSTS.FEED}?page=${page}&limit=15`);
      const data = response.data.data || response.data;
      const posts = Array.isArray(data.posts || data) ? (data.posts || data) : [];
      const hasMore = typeof data.hasMore === 'boolean' ? data.hasMore : posts.length >= 15;
      return { posts, page, hasMore };
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to load more posts');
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
  async (arg: string | { postId: string; userId?: string }, { rejectWithValue }) => {
    const postId = typeof arg === 'string' ? arg : arg.postId;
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
  isLoadingMore: boolean;
  page: number;
  hasMore: boolean;
  error: string | null;
}

const initialState: PostState = {
  feed: [],
  isLoading: false,
  isLoadingMore: false,
  page: 1,
  hasMore: true,
  error: null,
};

export const postSlice = createSlice({
  name: 'post',
  initialState,
  reducers: {
    postLiked: (state, action: PayloadAction<any>) => {
      const { postId, userId, liked, likesCount, likes } = action.payload;
      const targetId = postId || action.payload._id || action.payload.id;
      const post = state.feed.find((p: any) => (p._id || p.id) === targetId);
      if (post) {
        if (typeof likesCount === 'number') {
          post.likesCount = likesCount;
          post.likeCount = likesCount;
        } else if (typeof likes === 'number') {
          post.likesCount = likes;
          post.likeCount = likes;
        } else if (Array.isArray(likes)) {
          post.likes = likes;
          post.likesCount = likes.length;
          post.likeCount = likes.length;
        }
      }
    },
    postRemoved: (state, action: PayloadAction<string>) => {
      const postId = action.payload;
      state.feed = state.feed.filter((p: any) => (p._id || p.id) !== postId);
    },
    commentAdded: (state, action: PayloadAction<string>) => {
      const postId = action.payload;
      const post = state.feed.find((p: any) => (p._id || p.id) === postId);
      if (post) {
        const currentCount = typeof post.commentsCount === 'number'
          ? post.commentsCount
          : (typeof post.commentCount === 'number'
            ? post.commentCount
            : (Array.isArray(post.comments) ? post.comments.length : 0));
        const nextCount = currentCount + 1;
        post.commentsCount = nextCount;
        post.commentCount = nextCount;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFeed.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchFeed.fulfilled, (state, action) => {
        state.isLoading = false;
        const payload: any = action.payload;
        if (Array.isArray(payload)) {
          state.feed = payload;
          state.hasMore = false;
        } else {
          state.feed = Array.isArray(payload?.posts) ? payload.posts : [];
          state.hasMore = Boolean(payload?.hasMore);
        }
        state.page = 1;
      })
      .addCase(fetchFeed.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchMoreFeed.pending, (state) => {
        state.isLoadingMore = true;
      })
      .addCase(fetchMoreFeed.fulfilled, (state, action) => {
        state.isLoadingMore = false;
        const { posts, page, hasMore } = action.payload;
        const seen = new Set(state.feed.map((p: any) => String(p._id || p.id)));
        const fresh = (posts || []).filter((p: any) => {
          const id = String(p._id || p.id);
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        state.feed = [...state.feed, ...fresh];
        state.page = page;
        state.hasMore = Boolean(hasMore) && fresh.length > 0;
      })
      .addCase(fetchMoreFeed.rejected, (state) => {
        state.isLoadingMore = false;
      })
      .addCase(createPost.fulfilled, (state, action) => {
        const newPost = action.payload?.post || action.payload;
        if (newPost) {
          state.feed = [newPost, ...state.feed];
        }
      })
      // Optimistic in-place update when user taps like/dislike
      .addCase(toggleLike.pending, (state, action) => {
        const arg = action.meta.arg;
        const postId = typeof arg === 'string' ? arg : arg.postId;
        const userId = typeof arg === 'string' ? undefined : arg.userId;
        const post = state.feed.find((p: any) => (p._id || p.id) === postId);
        if (post) {
          const hasExplicitLikeFlag = typeof post.isLiked === 'boolean' || typeof post.liked === 'boolean';
          const likedByArray = Boolean(
            userId &&
            Array.isArray(post.likes) &&
            post.likes.some((l: any) => {
              const id = typeof l === 'string' ? l : (l?._id || l?.id || l?.userId);
              return id === userId;
            })
          );
          const currentlyLiked = hasExplicitLikeFlag
            ? Boolean(post.isLiked || post.liked)
            : likedByArray;
          const nextLiked = !currentlyLiked;
          post.isLiked = nextLiked;
          post.liked = nextLiked;
          const currentCount = typeof post.likesCount === 'number' 
            ? post.likesCount 
            : (typeof post.likeCount === 'number' 
              ? post.likeCount 
              : (Array.isArray(post.likes) ? post.likes.length : (typeof post.likes === 'number' ? post.likes : 0)));
          const nextCount = nextLiked ? currentCount + 1 : Math.max(0, currentCount - 1);
          post.likesCount = nextCount;
          post.likeCount = nextCount;
        }
      })
      .addCase(toggleLike.fulfilled, (state, action) => {
        const { postId, updatedPost } = action.payload as { postId: string; updatedPost: any };
        const post = state.feed.find((p: any) => (p._id || p.id) === postId);
        if (post && updatedPost) {
          const serverLiked = typeof updatedPost.liked === 'boolean' ? updatedPost.liked : updatedPost.isLiked;
          const serverLikesCount = typeof updatedPost.likesCount === 'number' 
            ? updatedPost.likesCount 
            : (typeof updatedPost.likes === 'number' ? updatedPost.likes : (typeof updatedPost.likeCount === 'number' ? updatedPost.likeCount : undefined));

          if (typeof serverLiked === 'boolean') {
            post.isLiked = serverLiked;
            post.liked = serverLiked;
          }
          if (typeof serverLikesCount === 'number') {
            post.likesCount = serverLikesCount;
            post.likeCount = serverLikesCount;
          }
          if (Array.isArray(updatedPost.likes)) {
            post.likes = updatedPost.likes;
          }
        }
      })
      .addCase(toggleLike.rejected, (state, action) => {
        const arg = action.meta.arg;
        const postId = typeof arg === 'string' ? arg : arg.postId;
        const post = state.feed.find((p: any) => (p._id || p.id) === postId);
        if (post) {
          // Revert optimistic update on failure
          const currentlyLiked = Boolean(post.isLiked || post.liked);
          const nextLiked = !currentlyLiked;
          post.isLiked = nextLiked;
          post.liked = nextLiked;
          const currentCount = typeof post.likesCount === 'number' ? post.likesCount : (typeof post.likeCount === 'number' ? post.likeCount : 0);
          const nextCount = nextLiked ? currentCount + 1 : Math.max(0, currentCount - 1);
          post.likesCount = nextCount;
          post.likeCount = nextCount;
        }
      });
  },
});

export const { postLiked, postRemoved, commentAdded } = postSlice.actions;

export default postSlice.reducer;
