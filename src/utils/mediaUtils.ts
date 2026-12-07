import { Platform } from 'react-native';
import { SOCKET_SERVER_URL, getSocketServerUrl } from '../core/api/endpoints';

/**
 * Robustly converts any media URL (relative, absolute, or localhost) into a fully-qualified
 * reachable URL for both Android Emulators and Physical Devices.
 */
export const getMediaUrl = (url?: any): string => {
  if (!url) return '';

  let resolved = '';
  if (typeof url === 'string') {
    resolved = url.trim();
  } else if (typeof url === 'object') {
    resolved = (url.url || url.uri || url.filePath || url.avatar || '').trim();
  }

  if (!resolved) return '';

  // Local file system or data URIs (e.g. from ImagePicker or local cache) should not be prefixed or altered
  if (
    resolved.startsWith('file://') ||
    resolved.startsWith('content://') ||
    resolved.startsWith('data:') ||
    resolved.startsWith('blob:')
  ) {
    return resolved;
  }

  const activeServerUrl = (typeof getSocketServerUrl === 'function' ? getSocketServerUrl() : SOCKET_SERVER_URL).replace(/\/$/, '');

  // If path is relative (e.g. 'uploads/xyz.jpg' or '/uploads/xyz.jpg'), attach server URL
  if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
    const cleanPath = resolved.startsWith('/') ? resolved : `/${resolved}`;
    resolved = `${activeServerUrl}${cleanPath}`;
  }

  // Replace any stale or foreign local origins (10.0.2.2, localhost, 127.0.0.1, or local IP) with activeServerUrl
  if (activeServerUrl) {
    resolved = resolved.replace(/^http:\/\/(10\.0\.2\.2|localhost|127\.0\.0\.1|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?/, activeServerUrl);
  }

  // Ensure production cloud URLs use HTTPS to prevent Android cleartext / SSL redirect drops
  if (resolved.startsWith('http://') && (resolved.includes('onrender.com') || activeServerUrl.startsWith('https://'))) {
    resolved = resolved.replace('http://', 'https://');
  }

  return resolved;
};

/**
 * Returns a React Native Image source object with Authorization headers
 * for Phase 6B authenticated media URLs.
 */
export const getAuthenticatedMediaSource = (url?: string | null, token?: string | null): { uri: string; headers?: Record<string, string> } => {
  const resolvedUri = getMediaUrl(url);
  if (!resolvedUri) return { uri: '' };

  if (token && resolvedUri.includes('/api/v1/media/')) {
    return {
      uri: resolvedUri,
      headers: {
        Authorization: `Bearer ${token}`
      }
    };
  }

  return { uri: resolvedUri };
};
