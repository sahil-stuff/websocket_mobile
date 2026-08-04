/**
 * Centralized API Endpoint Constants for Mobile Client
 */
// Use your computer's actual Wi-Fi IP address so the physical OnePlus phone can connect
export const API_BASE_URL = 'http://localhost:4000/api';
export const SOCKET_SERVER_URL = 'http://localhost:4000';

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
    REMOVE: (handle: string) => `/friends/${handle}`,
  },
  USERS: {
    PROFILE: (handle: string) => `/users/${handle}`,
    FOLLOW: (id: string) => `/users/${id}/follow`,
    UNFOLLOW: (id: string) => `/users/${id}/unfollow`,
    PUSH_TOKEN: '/users/push-token',
  },
  LOCATION: {
    NEARBY: '/map/data',
    UPDATE: '/location/update',
    GEOFENCES: '/geofences',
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
  },
  STORIES: {
    GET_ALL: '/stories',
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
    DETAIL: (id: string) => `/meetings/${id}`,
    JOIN: (id: string) => `/meetings/${id}/join`,
  },
  VLOGS: {
    FEED: '/vlogs',
  },
  BUSINESS: {
    LIST: '/business',
  },
  VOICE: {
    LIST: '/voice-channels',
  }
};
