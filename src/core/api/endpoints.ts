let Constants: any = {};
try {
  Constants = require('expo-constants').default || require('expo-constants');
} catch (e) {}

let Platform: any = { OS: 'android' };
try {
  Platform = require('react-native').Platform;
} catch (e) {}

let Device: any = {};
try {
  Device = require('expo-device');
} catch (e) {}

// Get API configuration from app.config.js extra
const extra = Constants.expoConfig?.extra || {};

// Determine if we're running on Android emulator (prefer expo-device over deprecated Constants.isDevice)
const isPhysicalDevice =
  typeof Device.isDevice === 'boolean' ? Device.isDevice : Boolean(Constants.isDevice);
const isAndroidEmulator = Platform.OS === 'android' && !isPhysicalDevice;

// Helper to extract development host machine IP when running with Expo
const getDevServerIp = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).linkingUri ||
    (Constants as any).manifest?.debuggerHost ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;

  if (hostUri && typeof hostUri === 'string') {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1' && ip !== '0.0.0.0') {
      return ip;
    }
  }
  return '';
};

const RENDER_API_URL = 'https://websocket-chat-app-docker.onrender.com/api';
const RENDER_SOCKET_URL = 'https://websocket-chat-app-docker.onrender.com';

const isProduction =
  process.env.APP_ENV === 'production' ||
  process.env.NODE_ENV === 'production' ||
  (typeof __DEV__ !== 'undefined' && !__DEV__) ||
  process.env.EXPO_PUBLIC_USE_RENDER === 'true';

const activeDevIp = getDevServerIp();
const hasLanIp = !!activeDevIp && activeDevIp !== 'localhost' && activeDevIp !== '127.0.0.1' && activeDevIp !== '10.0.2.2';

// Check if adb reverse is active (set EXPO_PUBLIC_ADB_REVERSE_ACTIVE=true when running `adb reverse tcp:4000 tcp:4000`)
// When true, emulator should use localhost instead of 10.0.2.2
const isAdbReverseActive = process.env.EXPO_PUBLIC_ADB_REVERSE_ACTIVE === 'true';

// For Android emulator: use localhost when adb reverse is active, otherwise 10.0.2.2
const getEmulatorApiUrl = () => isAdbReverseActive ? 'http://localhost:4000/api' : 'http://10.0.2.2:4000/api';
const getEmulatorSocketUrl = () => isAdbReverseActive ? 'http://localhost:4000' : 'http://10.0.2.2:4000';

export const CANDIDATE_API_URLS = isProduction
  ? [RENDER_API_URL]
  : Platform.OS === 'android'
    ? isAndroidEmulator
      ? [
          getEmulatorApiUrl(),
          ...(hasLanIp ? [`http://${activeDevIp}:4000/api`] : []),
        ]
      : [
          'http://localhost:4000/api',
          ...(hasLanIp ? [`http://${activeDevIp}:4000/api`] : []),
        ]
    : [
        'http://localhost:4000/api',
        ...(hasLanIp ? [`http://${activeDevIp}:4000/api`] : []),
      ];

export const CANDIDATE_SOCKET_URLS = isProduction
  ? [RENDER_SOCKET_URL]
  : Platform.OS === 'android'
    ? isAndroidEmulator
      ? [
          getEmulatorSocketUrl(),
          ...(hasLanIp ? [`http://${activeDevIp}:4000`] : []),
        ]
      : [
          'http://localhost:4000',
          ...(hasLanIp ? [`http://${activeDevIp}:4000`] : []),
        ]
    : [
        'http://localhost:4000',
        ...(hasLanIp ? [`http://${activeDevIp}:4000`] : []),
      ];

let activeCandidateIndex = 0;

export let API_BASE_URL = CANDIDATE_API_URLS[0];
export let SOCKET_SERVER_URL = CANDIDATE_SOCKET_URLS[0];

const hasExplicitRemoteEndpoint = (): boolean => {
  if (isProduction) return true;
  const envApi = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (
    envApi &&
    !envApi.includes('10.0.2.2') &&
    !envApi.includes('localhost') &&
    !envApi.includes('127.0.0.1')
  ) {
    return true;
  }
  return isNgrokUrl(API_BASE_URL);
};

export const rotateToNextCandidateUrl = (): string => {
  if (hasExplicitRemoteEndpoint()) {
    return API_BASE_URL;
  }
  activeCandidateIndex = (activeCandidateIndex + 1) % CANDIDATE_API_URLS.length;
  API_BASE_URL = CANDIDATE_API_URLS[activeCandidateIndex];
  SOCKET_SERVER_URL = CANDIDATE_SOCKET_URLS[activeCandidateIndex];
  console.log(`[NetworkFailover] Switched active API base URL to candidate ${activeCandidateIndex}: ${API_BASE_URL}`);
  return API_BASE_URL;
};

export const isNgrokUrl = (url?: string | null): boolean => {
  if (!url) return false;

  let hostname: string;
  try {
    // Use URL parser to extract hostname safely
    const parsed = new URL(url);
    hostname = parsed.hostname;
  } catch {
    // Fallback for React Native/Hermes edge cases where new URL() throws
    // Extract hostname using regex (protocol://hostname[:port]/...)
    const match = url.match(/^https?:\/\/([^/:?#]+)/i);
    if (!match) return false;
    hostname = match[1];
  }

  // Validate ONLY the hostname against known ngrok domains
  // Must match: *.ngrok-free.app, *.ngrok-free.dev, *.ngrok.io, *.ngrok.app
  // Allows multiple subdomain levels (e.g., sub.domain.ngrok-free.app)
  const ngrokDomainRegex =
    /^(?:[a-z0-9-]+\.)*(?:ngrok-free\.app|ngrok-free\.dev|ngrok\.io|ngrok\.app)$/i;
  return ngrokDomainRegex.test(hostname);
};

export const getApiBaseUrl = (): string => {
  if (isProduction) {
    return RENDER_API_URL;
  }

  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (
    envUrl &&
    !envUrl.includes('10.0.2.2') &&
    !envUrl.includes('localhost') &&
    !envUrl.includes('127.0.0.1')
  ) {
    return envUrl;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const { hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:4000/api';
    }
    return '/api';
  }

  return API_BASE_URL || CANDIDATE_API_URLS[activeCandidateIndex] || CANDIDATE_API_URLS[0];
};

export const getSocketServerUrl = (): string => {
  if (isProduction) {
    return RENDER_SOCKET_URL;
  }

  const envUrl = process.env.EXPO_PUBLIC_SOCKET_SERVER_URL;
  if (
    envUrl &&
    !envUrl.includes('10.0.2.2') &&
    !envUrl.includes('localhost') &&
    !envUrl.includes('127.0.0.1')
  ) {
    return envUrl;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const { hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:4000';
    }
    return '';
  }

  return SOCKET_SERVER_URL || CANDIDATE_SOCKET_URLS[activeCandidateIndex] || CANDIDATE_SOCKET_URLS[0];
};

API_BASE_URL = getApiBaseUrl();
SOCKET_SERVER_URL = getSocketServerUrl();

let probePromise: Promise<string> | null = null;

export const probeAndSelectActiveEndpoint = async (): Promise<string> => {
  if (probePromise) return probePromise;

  probePromise = (async () => {
    try {
      if (isProduction) {
        activeCandidateIndex = 0;
        API_BASE_URL = RENDER_API_URL;
        SOCKET_SERVER_URL = RENDER_SOCKET_URL;
        console.log(`[FastEndpointProbe] Production build mode active: locked to Render cloud backend (${API_BASE_URL})`);
        return API_BASE_URL;
      }

      if (hasExplicitRemoteEndpoint()) {
        console.log(`[FastEndpointProbe] Explicit remote endpoint active, skipping :4000 probe (${API_BASE_URL})`);
        return API_BASE_URL;
      }

      // In local dev mode, keep primary local candidate unless unreachable
      const primaryUrl = CANDIDATE_API_URLS[0];
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const response = await fetch(`${primaryUrl}/health`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (response.status < 500) {
          activeCandidateIndex = 0;
          API_BASE_URL = CANDIDATE_API_URLS[0];
          SOCKET_SERVER_URL = CANDIDATE_SOCKET_URLS[0];
          console.log(`[FastEndpointProbe] Confirmed local backend active at: ${API_BASE_URL}`);
          return API_BASE_URL;
        }
      } catch {
        // Local primary failed, probe local remaining candidates first
      }

      const probeResults = await Promise.all(
        CANDIDATE_API_URLS.map(async (url) => {
          const index = CANDIDATE_API_URLS.indexOf(url);
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);
            const response = await fetch(`${url}/health`, {
              method: 'GET',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            });
            clearTimeout(timeoutId);
            return { index, url, ok: response.status < 500 };
          } catch {
            return { index, url, ok: false };
          }
        })
      );

      const working = probeResults.find((r) => r.ok);
      if (working) {
        activeCandidateIndex = working.index;
        API_BASE_URL = CANDIDATE_API_URLS[activeCandidateIndex];
        SOCKET_SERVER_URL = CANDIDATE_SOCKET_URLS[activeCandidateIndex];
        console.log(`[FastEndpointProbe] Locked onto local candidate ${working.index}: ${working.url}`);
      } else {
        // In local dev/testing, NEVER silently switch to Render!
        console.log(`[FastEndpointProbe] Local candidates unreachable (${CANDIDATE_API_URLS.join(', ')}). Retaining local dev target: ${CANDIDATE_API_URLS[0]}`);
      }
    } catch (e) {
      console.log('[FastEndpointProbe] Error during probing:', e);
    } finally {
      probePromise = null;
    }
    return API_BASE_URL;
  })();

  return probePromise;
};

// Trigger instant background probe on module load only when no explicit remote endpoint is configured
if (Platform.OS !== 'web' && !hasExplicitRemoteEndpoint()) {
  probeAndSelectActiveEndpoint();
}

console.log(`[API Config] Active API Base URL: ${API_BASE_URL}`);
console.log(`[API Config] Active Socket URL: ${SOCKET_SERVER_URL}`);

export const ENDPOINTS = {
  UPLOAD: '/upload',
  AUTH: {
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
    CHECK_HANDLE: '/auth/check-handle',
    REFRESH: '/auth/refresh-token',
    ME: '/auth/me',
    LOGOUT: '/auth/logout',
    CHANGE_PASSWORD: '/auth/password/change',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD_QUESTIONS: '/auth/reset-password-questions',
    RESET_PASSWORD_OTP: '/auth/reset-password-otp',
    SECURITY_QUESTIONS: '/auth/security-questions',
    PREDEFINED_SECURITY_QUESTIONS: '/auth/security-questions/predefined',
    SEND_OTP: '/auth/otp/send',
    VERIFY_OTP: '/auth/otp/verify',
    LOGIN_OTP: '/auth/otp/login',
    GOOGLE_AUTH: '/auth/google',
    SETUP_2FA: '/auth/2fa/setup',
    VERIFY_2FA_SETUP: '/auth/2fa/verify-setup',
    DISABLE_2FA: '/auth/2fa/disable',
    LOGIN_VERIFY_2FA: '/auth/2fa/login-verify',
  },
  CHAT: {
    CONVERSATIONS: '/chats',
    INDIVIDUAL: '/chats/individual',
    MESSAGES: (chatId: string) => `/messages/${chatId}`,
    SEND: '/messages',
    REACT: (messageId: string) => `/messages/${messageId}/react`,
    DELETE: (messageId: string) => `/messages/${messageId}`,
    EDIT: (messageId: string) => `/messages/${messageId}`,
    STARRED: '/messages/starred',
    SEARCH: (id: string) => `/messages/${id}/search`,
    MEDIA: (id: string) => `/messages/${id}/media`,
    DELETE_FOR_ME: (id: string) => `/messages/${id}/delete-for-me`,
    DELETE_FOR_EVERYONE: (id: string) => `/messages/${id}/delete-for-everyone`,
    SEARCH_CHATS: '/chats/search',
    UNREAD_COUNT: '/chats/unread/count',
    CREATE_GROUP: '/chats/group',
    MUTE: (id: string) => `/chats/${id}/mute`,
    ARCHIVE: (id: string) => `/chats/${id}/archive`,
    READ: (id: string) => `/chats/${id}/read`,
    CLEAR: (id: string) => `/chats/${id}/clear`,
  },
  FRIENDS: {
    ALL: '/friends',
    REQUESTS: '/friends/requests',
    SUGGESTIONS: '/friends/suggestions',
    REQUEST: '/friends/request',
    ACCEPT: '/friends/accept',
    REJECT: '/friends/reject',
    REMOVE: '/friends/remove',
  },
  USERS: {
    SEARCH: '/users/search',
    PROFILE: (handle: string) => `/users/${handle}`,
    PROFILE_UPDATE: '/users/profile',
    SETTINGS: '/users/settings',
    FOLLOW: (id: string) => `/users/${id}/follow`,
    UNFOLLOW: (id: string) => `/users/${id}/unfollow`,
    BLOCK: (id: string) => `/users/${id}/block`,
    UNBLOCK: (id: string) => `/users/${id}/block`,
    PUSH_TOKEN: '/users/push-token',
  },
  LOCATION: {
    NEARBY: '/map/data',
    UPDATE: '/location/update',
    HISTORY: '/location/history',
    GEOFENCES: '/geofences',
  },
  MAP: {
    ROUTE: '/map/route',
  },

  SEARCH: {
    PLACES: '/places',
    NEARBY_PLACES: '/places/nearby',
    ROUTING: '/routing/plan',
  },
  DATING: {
    DISCOVERY: '/dating/discovery/feed',
    LIKE: (profileId: string) => `/dating/discovery/like/${profileId}`,
    PASS: (profileId: string) => `/dating/discovery/pass/${profileId}`,
    MATCHES: '/dating/matches',
    PROFILE: '/dating/profile',
    PAUSE: '/dating/profile/pause',
    RESUME: '/dating/profile/resume',
    PRIVACY: '/dating/profile/privacy',
    BLOCK: (id: string) => `/dating/profile/block/${id}`,
    UNBLOCK: (id: string) => `/dating/profile/unblock/${id}`,
    REPORT: (id: string) => `/dating/profile/report/${id}`,
  },
  DISCOVERY: {
    FEED: '/discovery/feed',
    LIKE: (profileId: string) => `/discovery/like/${profileId}`,
    PASS: (profileId: string) => `/discovery/pass/${profileId}`,
    MATCHES: '/discovery/matches',
    UNMATCH: (matchId: string) => `/discovery/matches/${matchId}`,
  },
  EVENTS: {
    NEARBY: '/events/nearby',
    DETAIL: (id: string) => `/events/${id}`,
    CREATE: '/events',
    RSVP: (id: string) => `/events/${id}/rsvp`,
    ATTENDEES: (id: string) => `/events/${id}/attendees`,
    CHECKIN: (id: string) => `/events/${id}/checkin`,
    CANCEL: (id: string) => `/events/${id}/cancel`,
  },
  POSTS: {
    FEED: '/posts/feed',
    CREATE: '/posts',
    LIKE: (id: string) => `/posts/${id}/like`,
    DELETE: (id: string) => `/posts/${id}`,
    ARCHIVE: (id: string) => `/posts/${id}/archive`,
    UNARCHIVE: (id: string) => `/posts/${id}/unarchive`,
    ARCHIVED: '/posts/archived',
    HIDE: (id: string) => `/posts/${id}/hide`,
    REPORT: (id: string) => `/posts/${id}/report`,
    COMMENTS: (postId: string) => `/posts/${postId}/comments`,
    COMMENT_LIKE: (postId: string, commentId: string) => `/posts/${postId}/comments/${commentId}/like`,
    COMMENT_REPLY: (postId: string, commentId: string) => `/posts/${postId}/comments/${commentId}/reply`,
  },
  STORIES: {
    GET_ALL: '/stories',
    ACTIVE: '/stories/active',
    CREATE: '/stories',
    VIEW: (id: string) => `/stories/${id}/views`,
    DELETE: (id: string) => `/stories/${id}`,
    FRIENDS: '/stories/friends',
    USER: (userId: string) => `/stories/user/${userId}`,
    LIKE: (id: string) => `/stories/${id}/like`,
    REPLY: (id: string) => `/stories/${id}/reply`,
    SHARE: (id: string) => `/stories/${id}/share`,
  },
  COMMUNITIES: {
    LIST: '/communities',
    DISCOVER: '/communities/discover',
    MY: '/communities/my',
    DETAIL: (id: string) => `/communities/${id}`,
    JOIN: (id: string) => `/communities/${id}/join`,
    LEAVE: (id: string) => `/communities/${id}/leave`,
    CHANNELS: (id: string) => `/communities/${id}/channels`,
  },
  CALLS: {
    INITIATE: '/calls/initiate',
    JOIN: (callId: string) => `/calls/${callId}/join`,
    END: (callId: string) => `/calls/${callId}/end`,
    VOICE_ROOMS: '/voice-channels',
  },
  MEETINGS: {
    LIST: '/meetings',
    CREATE: '/meetings',
    DETAIL: (id: string) => `/meetings/${id}`,
    UPDATE: (id: string) => `/meetings/${id}`,
    DELETE: (id: string) => `/meetings/${id}`,
    JOIN: (id: string) => `/meetings/${id}/join`,
    LEAVE: (id: string) => `/meetings/${id}/leave`,
    END: (id: string) => `/meetings/${id}/end`,
    PARTICIPANTS: (id: string) => `/meetings/${id}/participants`,
    INVITE: (id: string) => `/meetings/${id}/invite`,
    RECORDING_START: (id: string) => `/meetings/${id}/recording/start`,
    RECORDING_STOP: (id: string) => `/meetings/${id}/recording/stop`,
    BY_CODE: (code: string) => `/meetings/by-code/${code}`,
    WAITING_ROOM_APPROVE: (id: string, userId: string) => `/meetings/${id}/waiting-room/approve/${userId}`,
    ACCEPT_INVITE: (id: string) => `/meetings/invitations/${id}/accept`,
    BREAKOUT_ROOMS: (id: string) => `/meetings/${id}/breakout-rooms`,
  },
  VLOGS: {
    FEED: '/vlogs',
    DISCOVER: '/vlogs/discover',
    CREATE: '/vlogs',
    DETAIL: (id: string) => `/vlogs/${id}`,
    MY: (handle: string) => `/vlogs/my-vlogs/${handle}`,
    LIKE: (id: string) => `/vlogs/${id}/like`,
    DELETE: (id: string) => `/vlogs/${id}`,
  },
  BUSINESSES: {
    LIST: '/businesses',
    NEARBY: '/businesses/nearby',
    DETAIL: (id: string) => `/businesses/${id}`,
    CREATE: '/businesses',
    UPDATE: (id: string) => `/businesses/${id}`,
    DELETE: (id: string) => `/businesses/${id}`,
    REVIEW: (id: string) => `/businesses/${id}/review`,
    REVIEWS: (id: string) => `/businesses/${id}/reviews`,
    CHECKIN: (id: string) => `/businesses/${id}/checkin`,
    PROMOTIONS: (id: string) => `/businesses/${id}/promotions`,
    REDEEM_PROMO: (id: string, promoId: string) => `/businesses/${id}/promotions/${promoId}/redeem`,
  },
  GROUPS: {
    LIST: '/groups',
    DISCOVER: '/groups/discover',
    CREATE: '/groups',
    DETAIL: (id: string) => `/groups/${id}`,
    MEMBERS: (id: string) => `/groups/${id}/members`,
    JOIN: (id: string) => `/groups/${id}/join`,
    ADD_MEMBER: (id: string) => `/groups/${id}/members`,
    REMOVE_MEMBER: (id: string, identifier: string) => `/groups/${id}/members/${identifier}`,
    MESSAGES: (id: string) => `/groups/${id}/messages`,
    SEND_MESSAGE: (id: string) => `/groups/${id}/messages`,
    EDIT_MESSAGE: (id: string, msgId: string) => `/groups/${id}/messages/${msgId}`,
    DELETE_MESSAGE: (id: string, msgId: string) => `/groups/${id}/messages/${msgId}`,
    REACT_MESSAGE: (id: string, msgId: string) => `/groups/${id}/messages/${msgId}/react`,
    SETTINGS: (id: string) => `/groups/${id}/settings`,
    END: (id: string) => `/groups/${id}/end`,
    CREATE_INVITE: (id: string) => `/groups/${id}/invites`,
    GET_INVITES: (id: string) => `/groups/${id}/invites`,
    REVOKE_INVITE: (id: string, inviteId: string) => `/groups/${id}/invites/${inviteId}`,
    VALIDATE_INVITE: (code: string) => `/groups/invites/${code}/validate`,
    JOIN_VIA_INVITE: (code: string) => `/groups/invites/${code}/join`,
  },
  NOTIFICATIONS: {
    LIST: '/notifications',
    UNREAD_COUNT: '/notifications/unread-count',
    MARK_READ: (id: string) => `/notifications/${id}/read`,
    MARK_ALL_READ: '/notifications/read-all',
    DELETE: (id: string) => `/notifications/${id}`,
    CLEAR_ALL: '/notifications/clear-all',
  },
  VOICE: {
    LIST: '/voice-channels',
    ACTIVE: '/voice-channels/active',
    CREATE: '/voice-channels',
    DETAIL: (id: string) => `/voice-channels/${id}`,
    JOIN: (id: string) => `/voice-channels/${id}/join`,
    LEAVE: (id: string) => `/voice-channels/${id}/leave`,
    END: (id: string) => `/voice-channels/${id}/end`,
    JOIN_BY_CODE: '/voice-channels/join-by-code',
    INVITE: (id: string) => `/voice-channels/${id}/invite`,
    BOOKMARK: (id: string) => `/voice-channels/${id}/bookmark`,
    BOOKMARKS: '/voice-channels/bookmarks/list',
    FRIENDS_ONLINE: '/voice-channels/friends/online',
  }
};
