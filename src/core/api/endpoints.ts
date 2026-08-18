/**
 * Centralized API Endpoint Constants for Mobile Client
 */
import { Platform } from 'react-native';

// Connect to live Render backend
export const API_BASE_URL = 'https://websocket-chat-app-x7xr.onrender.com/api';
export const SOCKET_SERVER_URL = 'https://websocket-chat-app-x7xr.onrender.com';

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
    ROUTING: '/routing/plan',
  },
  DATING: {
    DISCOVERY: '/dating/discover',
    SWIPE: '/dating/swipe',
    MATCHES: '/dating/matches',
    PROFILE: '/dating/profile',
  },
  EVENTS: {
    DISCOVER: '/events',
    DETAIL: (id: string) => `/events/${id}`,
    CREATE: '/events',
    RSVP: (id: string) => `/events/${id}/rsvp`,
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
    VIEW: '/stories/:id/view',
    DELETE: '/stories/:id'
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
  },
  VLOGS: {
    FEED: '/vlogs',
    CREATE: '/vlogs',
  },
  BUSINESS: {
    LIST: '/business',
  },
  VOICE: {
    LIST: '/voice-channels',
    ACTIVE: '/voice-channels/active',
    CREATE: '/voice-channels',
    DETAIL: (id: string) => `/voice-channels/${id}`,
    JOIN: (id: string) => `/voice-channels/${id}/join`,
    LEAVE: (id: string) => `/voice-channels/${id}/leave`,
  }
};
