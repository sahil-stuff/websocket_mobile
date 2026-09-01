/**
 * Centralized API Endpoint Constants for Mobile Client
 * Dynamically determines API URLs based on environment
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Get API configuration from app.config.js extra
const extra = Constants.expoConfig?.extra || {};

// Determine if we're running on Android emulator
const isAndroidEmulator = Platform.OS === 'android' && !Constants.isDevice;

// On a real physical device, never use localhost/10.0.2.2
// In production builds, apiBaseUrl from app.config.js will already be the Render URL
const RENDER_API_URL = 'https://websocket-chat-app-x7xr.onrender.com/api';
const RENDER_SOCKET_URL = 'https://websocket-chat-app-x7xr.onrender.com';

const getApiBaseUrl = (): string => {
  if (typeof window !== 'undefined' && window.location) {
    const { hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:4000/api';
    }
    return '/api';
  }

  const baseUrl = extra.apiBaseUrl || process.env.EXPO_PUBLIC_API_BASE_URL;

  // On physical device or standalone APK build, default to Render URL if env is localhost/10.0.2.2
  if (Constants.isDevice) {
    if (!baseUrl || baseUrl.includes('localhost') || baseUrl.includes('10.0.2.2')) {
      return RENDER_API_URL;
    }
  }

  if (isAndroidEmulator && baseUrl?.includes('localhost')) {
    return baseUrl.replace('localhost', '10.0.2.2');
  }

  return baseUrl || RENDER_API_URL;
};

const getSocketServerUrl = (): string => {
  if (typeof window !== 'undefined' && window.location) {
    const { hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:4000';
    }
    return '';
  }

  const socketUrl = extra.socketServerUrl || process.env.EXPO_PUBLIC_SOCKET_SERVER_URL;

  if (Constants.isDevice) {
    if (!socketUrl || socketUrl.includes('localhost') || socketUrl.includes('10.0.2.2')) {
      return RENDER_SOCKET_URL;
    }
  }

  if (isAndroidEmulator && socketUrl?.includes('localhost')) {
    return socketUrl.replace('localhost', '10.0.2.2');
  }

  return socketUrl || RENDER_SOCKET_URL;
};

export const API_BASE_URL = getApiBaseUrl();
export const SOCKET_SERVER_URL = getSocketServerUrl();

export const ENDPOINTS = {
  UPLOAD: '/upload',
  AUTH: {
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
    REFRESH: '/auth/refresh-token',
    ME: '/auth/me',
    LOGOUT: '/auth/logout',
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
    SWIPE: (id: string, action: string) => `/dating/swipe/${id}/${action}`,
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
    FRIENDS_ONLINE: '/voice-channels/friends/online',
  }
};
