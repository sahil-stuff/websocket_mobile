/** @type {import('expo/config').Config} */
const IS_PROD = process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production' || process.env.EAS_BUILD_PROFILE === 'production';

const API_BASE_URL = IS_PROD
  ? 'https://websocket-chat-app-docker.onrender.com/api'
  : process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000/api';

const SOCKET_SERVER_URL = IS_PROD
  ? 'https://websocket-chat-app-docker.onrender.com'
  : process.env.EXPO_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';

const config = {
  expo: {
    name: IS_PROD ? 'WebSocket' : 'WebSocket (Dev)',
    slug: 'websocket-mobile',
    scheme: 'websocketmobile',
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'dark',
    icon: './assets/icon.jpg',
    splash: {
      image: './assets/splash.jpg',
      resizeMode: 'contain',
      backgroundColor: '#090d16',
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.websocket.app',
      config: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: 'com.websocket.app',
      googleServicesFile: './google-services.json',
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: './assets/icon.jpg',
        backgroundColor: '#090d16',
      },
      permissions: [
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
        'android.permission.MODIFY_AUDIO_SETTINGS',
        'android.permission.VIBRATE',
        'android.permission.RECEIVE_BOOT_COMPLETED',
        'android.permission.POST_NOTIFICATIONS',
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
      ],
      config: {
        googleMaps: {
          apiKey: IS_PROD
            ? (process.env.GOOGLE_MAPS_API_KEY || '')
            : (process.env.GOOGLE_MAPS_API_KEY || 'AIzaSyDummyKeyForDevelopmentPurposesOnly123'),
        },
      },
    },
    plugins: [
      'expo-router',
      'expo-notifications',
      'expo-local-authentication',
      [
        'expo-build-properties',
        {
          android: {
            minSdkVersion: 24,
            compileSdkVersion: 34,
            targetSdkVersion: 34,
          },
        },
      ],
      [
        'expo-location',
        {
          locationAlwaysAndWhenInUsePermission:
            'Allow WebSocket to use your location for Maps and Places.',
        },
      ],
      [
        'expo-camera',
        {
          cameraPermission: 'Allow WebSocket to access your camera for stories and video calls.',
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission: 'Allow WebSocket to access your photos for stories and profile.',
        },
      ],
    ],
    extra: {
      router: { origin: false },
      eas: { projectId: 'cf8f4065-35c0-409e-b2c1-4f4afb54c5cb' },
      apiBaseUrl: API_BASE_URL,
      socketServerUrl: SOCKET_SERVER_URL,
    },
  },
};

export default config;