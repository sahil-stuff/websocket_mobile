import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface User {
  _id?: string;
  id?: string;
  email: string;
  name?: string;
  handle?: string;
  avatar?: string;
  blockedUsers?: string[];
  theme?: 'light' | 'dark';
  notificationSettings?: {
    push?: boolean;
    email?: boolean;
  };
  privacySettings?: {
    profileVisibility?: 'public' | 'private';
    showMessagePreview?: boolean;
    showMessageTypePreview?: boolean;
    messagePreviewMode?: 'full' | 'generic' | 'type_only';
  };
  twoFactorAuth?: {
    enabled?: boolean;
    secret?: string;
  };
  isTwoFactorEnabled?: boolean;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  isLoading: boolean;
  error: string | null;
}

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  isHydrated: false,
  isLoading: false,
  error: null,
};

/**
 * Strip sensitive credential fields (such as 2FA secret) before persisting
 * user metadata to unencrypted AsyncStorage.
 */
export function sanitizeUserForPersistence(user: User | null): User | null {
  if (!user) return null;
  const sanitized: User = { ...user };
  if (sanitized.twoFactorAuth) {
    sanitized.twoFactorAuth = {
      enabled: Boolean(sanitized.twoFactorAuth.enabled),
    };
  }
  return sanitized;
}

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (
      state,
      action: PayloadAction<{ user: User; token: string }>
    ) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.isHydrated = true;
      state.isLoading = false;
      state.error = null;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.isHydrated = true;
      state.isLoading = false;
      state.error = null;
    },
    setAuthHydrated: (state, action: PayloadAction<boolean>) => {
      state.isHydrated = action.payload;
    },
    updateUser: (state, action: PayloadAction<Partial<User>>) => {
      if (state.user) {
        const existingPrivacy = state.user.privacySettings || {};
        const incomingPrivacy = action.payload.privacySettings || {};
        const existingNotifs = state.user.notificationSettings || {};
        const incomingNotifs = action.payload.notificationSettings || {};

        state.user = {
          ...state.user,
          ...action.payload,
          privacySettings: {
            ...existingPrivacy,
            ...incomingPrivacy,
          },
          notificationSettings: {
            ...existingNotifs,
            ...incomingNotifs,
          },
        };
      }
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
      state.isLoading = false;
    },
    tokenExpired: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.isHydrated = true;
    },
  },
});

export const { setCredentials, logout, updateUser, setLoading, setError, tokenExpired, setAuthHydrated } = authSlice.actions;
export default authSlice.reducer;
