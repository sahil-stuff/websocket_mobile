import { Platform } from 'react-native';
import { SOCKET_SERVER_URL } from '../core/api/endpoints';

/**
 * Robustly converts any media URL (relative, absolute, or localhost) into a fully-qualified
 * reachable URL for both Android Emulators and Physical Devices.
 */
export const getMediaUrl = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return '';

  let resolved = url.trim();

  // If path is relative (e.g. 'uploads/xyz.jpg' or '/uploads/xyz.jpg'), attach server URL
  if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
    const cleanPath = resolved.startsWith('/') ? resolved : `/${resolved}`;
    resolved = `${SOCKET_SERVER_URL}${cleanPath}`;
  }

  // Replace any stale localhost / 10.0.2.2 / 127.0.0.1 origins saved in DB with the active SOCKET_SERVER_URL
  const activeServerUrl = SOCKET_SERVER_URL.replace(/\/$/, '');
  
  if (
    activeServerUrl &&
    !activeServerUrl.includes('10.0.2.2') &&
    !activeServerUrl.includes('localhost') &&
    !activeServerUrl.includes('127.0.0.1')
  ) {
    resolved = resolved.replace(/^http:\/\/(10\.0\.2\.2|localhost|127\.0\.0\.1)(:\d+)?/, activeServerUrl);
  }

  return resolved;
};
