import axios from 'axios';
import { getApiBaseUrl, ENDPOINTS, isNgrokUrl } from '../api/endpoints';
import { getSecureItem, setSecureItem } from '../storage/secureStore';
import { getSessionGeneration } from './sessionLifecycle';

export const REFRESH_TIMEOUT_MS = 8000;

let inFlightRefresh: Promise<string> | null = null;
let inFlightGeneration: number | null = null;

/**
 * Clear any tracked in-flight refresh promise so a subsequent login session
 * cannot coalesce onto a stale-generation refresh attempt.
 */
export const invalidateInFlightRefresh = (): void => {
  inFlightRefresh = null;
  inFlightGeneration = null;
};

export const resetTokenRefreshStateForTesting = (): void => {
  inFlightRefresh = null;
  inFlightGeneration = null;
};

/**
 * Shared single-flight access-token refresh used by both Axios 401 recovery
 * and Socket `auth:token-expired` recovery.
 *
 * Uses raw `axios.post` (never `axiosClient`) to avoid interceptor recursion,
 * coalesces concurrent callers within the same `sessionGeneration`, and aborts
 * without persisting tokens if `getSessionGeneration()` changes mid-flight.
 */
export const refreshAccessToken = (): Promise<string> => {
  const requestGen = getSessionGeneration();

  if (inFlightRefresh && inFlightGeneration === requestGen) {
    return inFlightRefresh;
  }

  const refreshPromise = (async (): Promise<string> => {
    const refreshToken = await getSecureItem('refreshToken');
    if (requestGen !== getSessionGeneration()) {
      throw new Error('Authentication session invalidated during refresh');
    }
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const refreshBaseUrl = getApiBaseUrl();
    const res = await axios.post(
      `${refreshBaseUrl}${ENDPOINTS.AUTH.REFRESH}`,
      { refreshToken },
      {
        timeout: REFRESH_TIMEOUT_MS,
        ...(isNgrokUrl(refreshBaseUrl)
          ? { headers: { 'ngrok-skip-browser-warning': 'true' } }
          : {}),
      }
    );

    if (requestGen !== getSessionGeneration()) {
      throw new Error('Session invalidated during token refresh');
    }

    const { accessToken, refreshToken: newRefreshToken } = res.data?.data || res.data || {};
    if (!accessToken) {
      throw new Error('Refresh response missing accessToken');
    }

    await setSecureItem('accessToken', accessToken);
    if (requestGen !== getSessionGeneration()) {
      throw new Error('Session invalidated after access token write');
    }

    if (newRefreshToken) {
      await setSecureItem('refreshToken', newRefreshToken);
      if (requestGen !== getSessionGeneration()) {
        throw new Error('Session invalidated after refresh token write');
      }
    }

    return accessToken;
  })().finally(() => {
    if (inFlightRefresh === refreshPromise) {
      inFlightRefresh = null;
      inFlightGeneration = null;
    }
  });

  inFlightRefresh = refreshPromise;
  inFlightGeneration = requestGen;
  return refreshPromise;
};

