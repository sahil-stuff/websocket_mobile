import { configureStore, combineReducers } from '@reduxjs/toolkit';
import { 
  persistStore, 
  persistReducer,
  createTransform,
  FLUSH, 
  REHYDRATE, 
  PAUSE, 
  PERSIST, 
  PURGE, 
  REGISTER 
} from 'redux-persist';
import AsyncStorage from '@react-native-async-storage/async-storage';
import authReducer, { AuthState, sanitizeUserForPersistence } from '../features/auth/authSlice';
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

/**
 * P0-SEC: Never persist JWT tokens, 2FA secrets, or trust persisted isAuthenticated
 * in unencrypted AsyncStorage. Credentials live exclusively in SecureStore, and
 * cold-start routing waits for explicit SecureStore hydration/validation.
 */
export const authPersistenceTransform = createTransform<AuthState, Partial<AuthState>>(
  (inboundState) => ({
    user: sanitizeUserForPersistence(inboundState?.user ?? null),
  }),
  (outboundState) => ({
    user: sanitizeUserForPersistence(outboundState?.user ?? null),
    token: null,
    isAuthenticated: false,
    isHydrated: false,
    isLoading: false,
    error: null,
  }),
  { whitelist: ['auth'] }
);

const persistConfig = {
  key: 'root',
  storage: AsyncStorage,
  whitelist: ['auth', 'settings'],
  transforms: [authPersistenceTransform],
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
