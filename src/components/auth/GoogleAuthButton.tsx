import React, { useState } from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator, View, Alert } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../../features/auth/authSlice';
import { activateAccountSession } from '../../core/auth/sessionLifecycle';
import { setSecureItem } from '../../core/storage/secureStore';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { useToast } from '../../context/ToastContext';

// Safely load expo-web-browser to prevent "Cannot find native module ExpoWebBrowser" crash in unlinked dev builds
let WebBrowser: any = null;
try {
  WebBrowser = require('expo-web-browser');
  if (WebBrowser && typeof WebBrowser.maybeCompleteAuthSession === 'function') {
    WebBrowser.maybeCompleteAuthSession();
  }
} catch (_) {
  console.log('[GoogleAuthButton] expo-web-browser native module unavailable; will fall back to Linking URL handler.');
}

interface GoogleAuthButtonProps {
  mode?: 'signin' | 'signup';
  disabled?: boolean;
}

export const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  mode = 'signin',
  disabled = false
}) => {
  const router = useRouter();
  const dispatch = useDispatch();
  const { showError, showSuccess } = useToast();
  const [loading, setLoading] = useState(false);

  const handleGooglePress = async () => {
    if (loading || disabled) return;
    setLoading(true);

    try {
      // 1. Google OAuth Client ID check
      const googleClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;

      if (!googleClientId) {
        if (!__DEV__) {
          showError('Google Sign-In is not configured for this build.');
          setLoading(false);
          return;
        }
        // Dev-only fallback: prompt developer for test Google identity
        Alert.alert(
          'Google Authentication',
          'Google OAuth 2.0 Client ID is not yet set in environment. Would you like to authenticate using a test Google profile?',
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => setLoading(false)
            },
            {
              text: 'Continue as Google User',
              onPress: async () => {
                await executeBackendGoogleAuth({
                  googleUser: {
                    id: `g_${Date.now()}`,
                    email: 'google.tester@gmail.com',
                    name: 'Google User',
                    photo: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'
                  }
                });
              }
            }
          ]
        );
        return;
      }

      // 2. Real Google OAuth Flow with WebBrowser
      const redirectUri = 'https://websocket-chat-app-docker.onrender.com/api/auth/google/callback';
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${encodeURIComponent(googleClientId)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_type=token%20id_token` +
        `&scope=openid%20profile%20email` +
        `&nonce=${Date.now()}`;

      let result: any = null;
      if (WebBrowser && typeof WebBrowser.openAuthSessionAsync === 'function') {
        result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
      } else {
        await Linking.openURL(authUrl);
        setLoading(false);
        return;
      }

      if (result.type === 'success' && result.url) {
        // Extract id_token from hash or query
        const hashMatch = result.url.match(/id_token=([^&]+)/);
        const idToken = hashMatch ? decodeURIComponent(hashMatch[1]) : null;

        if (idToken) {
          await executeBackendGoogleAuth({ idToken });
        } else {
          showError('Could not retrieve Google ID Token.');
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      showError(err.message || 'Google authentication failed.');
      setLoading(false);
    }
  };

  const executeBackendGoogleAuth = async (payload: { idToken?: string; googleUser?: any }) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.GOOGLE_AUTH, payload);

      const token = res.data?.data?.token || res.data?.token;
      const refreshToken = res.data?.data?.refreshToken || res.data?.refreshToken;
      const user = res.data?.data?.user || res.data?.user;

      if (token && user) {
        await setSecureItem('accessToken', token);
        if (refreshToken) await setSecureItem('refreshToken', refreshToken);

        const { socketClient } = await import('../../core/socket/socketClient');
        const { registerSocketEventBus } = await import('../../core/socket/socketEventBus');
        const { store: reduxStore } = await import('../../store');

        await activateAccountSession(user, token, dispatch);
        socketClient.connect(token);
        registerSocketEventBus(reduxStore);

        showSuccess(res.data?.message || 'Authenticated with Google successfully!');
        router.replace('/(tabs)' as any);
      } else {
        showError('Missing authentication tokens in response.');
      }
    } catch (apiErr: any) {
      console.error('Backend Google Auth Error:', apiErr);
      const msg = apiErr.response?.data?.message || apiErr.message || 'Server failed to authenticate Google account.';
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={handleGooglePress}
      disabled={loading || disabled}
      activeOpacity={0.8}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color="#cbd5e1" size="small" />
        ) : (
          <>
            <View style={styles.iconContainer}>
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                />
                <Path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <Path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  fill="#FBBC05"
                />
                <Path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  fill="#EA4335"
                />
              </Svg>
            </View>
            <Text style={styles.text}>
              {mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
            </Text>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  iconContainer: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});

