import { createSlice, PayloadAction } from '@reduxjs/toolkit';

interface Story {
  id: string;
  userId: string;
  mediaUrl: string;
  createdAt: string;
}

interface Post {
  id: string;
  userId: string;
  content: string;
  likes: number;
}

interface Poll {
  id: string;
  question: string;
  options: { id: string; text: string; votes: number }[];
}

interface SocialState {
  stories: Story[];
  posts: Post[];
  polls: Poll[];
  loading: boolean;
  error: string | null;
}

const initialState: SocialState = {
  stories: [],
  posts: [],
  polls: [],
  loading: false,
  error: null,
};

const socialSlice = createSlice({
  name: 'social',
  initialState,
  reducers: {
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.loading = action.payload;
    },
    setStories: (state, action: PayloadAction<Story[]>) => {
      state.stories = action.payload;
    },
    setPosts: (state, action: PayloadAction<Post[]>) => {
      state.posts = action.payload;
    },
    setPolls: (state, action: PayloadAction<Poll[]>) => {
      state.polls = action.payload;
    },
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
    },
  },
});

export const { setLoading, setStories, setPosts, setPolls, setError } = socialSlice.actions;
export default socialSlice.reducer;
