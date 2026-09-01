import { configureStore, combineReducers } from '@reduxjs/toolkit';
import { 
  persistStore, 
  persistReducer, 
  FLUSH, 
  REHYDRATE, 
  PAUSE, 
  PERSIST, 
  PURGE, 
  REGISTER 
} from 'redux-persist';
import AsyncStorage from '@react-native-async-storage/async-storage';
import authReducer from '../features/auth/authSlice';
import chatReducer from '../features/chat/chatSlice';
import locationReducer from '../features/location/locationSlice';
import postReducer from '../features/post/postSlice';
import presenceReducer from '../features/presence/presenceSlice';
import datingReducer from '../features/dating/datingSlice';
import friendsReducer from '../features/friends/friendsSlice';
import vlogReducer from '../features/post/vlogSlice';
import communityReducer from '../features/community/communitySlice';
import voiceReducer from '../features/voice/voiceSlice';
import notificationReducer from '../features/notifications/notificationSlice';
import groupReducer from '../features/groups/groupSlice';
import storyReducer from '../features/stories/storySlice';
import settingsReducer from '../features/settings/settingsSlice';

const persistConfig = {
  key: 'root',
  storage: AsyncStorage,
  whitelist: ['auth', 'chat', 'post', 'location'],
};

const rootReducer = combineReducers({
  auth: authReducer,
  chat: chatReducer,
  location: locationReducer,
  post: postReducer,
  presence: presenceReducer,
  dating: datingReducer,
  friends: friendsReducer,
  vlog: vlogReducer,
  community: communityReducer,
  voice: voiceReducer,
  notifications: notificationReducer,
  groups: groupReducer,
  stories: storyReducer,
  settings: settingsReducer,
});

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
      immutableCheck: false,
    }),
});

export const persistor = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
