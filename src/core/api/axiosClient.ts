import axios, { InternalAxiosRequestConfig, AxiosError } from 'axios';
import { getApiBaseUrl, rotateToNextCandidateUrl, CANDIDATE_API_URLS, ENDPOINTS, isNgrokUrl } from './endpoints';
import { getSecureItem, removeSecureItem } from '../storage/secureStore';
import { getSessionGeneration, invalidateAccountSession } from '../auth/sessionLifecycle';
import {
  REFRESH_TIMEOUT_MS,
  refreshAccessToken,
  invalidateInFlightRefresh,
  resetTokenRefreshStateForTesting,
} from '../auth/tokenRefresh';

export { REFRESH_TIMEOUT_MS };

export const axiosClient = axios.create({
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 12000,
});

// Request Interceptor: Dynamically attach baseURL & bearer token
axiosClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    if (!config.baseURL) {
      config.baseURL = getApiBaseUrl();
    }
    if (isNgrokUrl(config.baseURL) && config.headers) {
      config.headers['ngrok-skip-browser-warning'] = 'true';
    }
    const token = await getSecureItem('accessToken');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Silent Token Refresh & Network Failover
let lastClearedGeneration: number | null = null;

const isIdempotentForFailover = (config?: InternalAxiosRequestConfig & { _allowFailoverRetry?: boolean }): boolean => {
  if (!config) return false;
  if (config._allowFailoverRetry) return true;
  const method = (config.method || 'get').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const headers = config.headers as Record<string, any> | undefined;
  return Boolean(headers && (headers['Idempotency-Key'] || headers['idempotency-key'] || headers['x-idempotency-key']));
};

const teardownAccountSession = async () => {
  try {
    const { invalidateAndAwaitWorkers } = require('../auth/sessionLifecycle');
    const drainResult = await invalidateAndAwaitWorkers(3000);
    if (!drainResult.settled) {
      console.warn('[SessionTeardown] Active workers did not settle within timeout:', drainResult.pendingWorkers);
    }
  } catch (err) {
    console.warn('[SessionTeardown] Worker invalidation warning:', err);
  }

  try {
    const { outboxService } = require('../../services/outboxService');
    outboxService.resetForAccountSwitch();
  } catch {}

  try {
    const { chatMigrationCoordinator } = require('../../services/chatMigrationCoordinator');
    chatMigrationCoordinator.resetForAccountSwitch();
  } catch {}

  try {
    const { mediaCacheService } = require('../../services/mediaCacheService');
    mediaCacheService.resetForAccountSwitch();
  } catch {}

  try {
    const { closeDatabase } = require('../storage/database');
    await closeDatabase();
  } catch (err) {
    console.warn('[SessionTeardown] Database close warning:', err);
  }
};

const clearSessionOnRefreshFailure = async () => {
  delete axiosClient.defaults.headers.common.Authorization;
  try {
    const { socketClient } = require('../socket/socketClient');
    socketClient.disconnect();
  } catch {}
  await teardownAccountSession();
  await removeSecureItem('accessToken');
  await removeSecureItem('refreshToken');
  try {
    const { store } = require('../../store');
    store.dispatch({ type: 'auth/tokenExpired' });
  } catch {}
};

/**
 * Invalidate any in-flight refresh attempt, settle queued 401 requests,
 * clear Authorization header, and disconnect the authenticated socket.
 * Uses canonical session generation from sessionLifecycle.
 */
export const invalidateAuthSession = () => {
  invalidateAccountSession(); // Increments canonical sessionGeneration
  invalidateInFlightRefresh();
  delete axiosClient.defaults.headers.common.Authorization;
  try {
    const { socketClient } = require('../socket/socketClient');
    socketClient.disconnect();
  } catch {}
};

/**
 * Coordinated logout cleanup: invalidates in-flight refreshes, disconnects
 * socket, drains workers, closes account SQLite DB, and removes session tokens
 * from SecureStore while preserving biometricEnabled & biometricRefreshToken.
 */
export const performCoordinatedLogout = async (dispatchLogout?: () => void) => {
  invalidateAuthSession();
  await teardownAccountSession();
  await removeSecureItem('accessToken');
  await removeSecureItem('refreshToken');
  if (dispatchLogout) {
    dispatchLogout();
  }
};

export const resetAuthInterceptorStateForTesting = () => {
  lastClearedGeneration = null;
  resetTokenRefreshStateForTesting();
};

axiosClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean; _networkRetryCount?: number; _allowFailoverRetry?: boolean };

    // Real TCP Network Connection Failures (Server offline or port unreachable)
    const isRealNetworkError = !error.response && (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK' || error.message?.includes('Network Error'));

    if (isRealNetworkError && isIdempotentForFailover(originalRequest)) {
      const currentRetryCount = originalRequest._networkRetryCount || 0;
      if (originalRequest && currentRetryCount < CANDIDATE_API_URLS.length - 1) {
        originalRequest._networkRetryCount = currentRetryCount + 1;
        const fallbackUrl = rotateToNextCandidateUrl();
        originalRequest.baseURL = fallbackUrl;
        console.log(`[AxiosFailover] Rotating candidate URL (${originalRequest._networkRetryCount}/${CANDIDATE_API_URLS.length}) to ${fallbackUrl}`);
        return axiosClient(originalRequest);
      }
      const activeBaseUrl = getApiBaseUrl();
      console.warn(`[Network Warning] Cannot connect to backend at ${activeBaseUrl}.`);
    }

    // 401 Silent Token Refresh (coalesced via shared refreshAccessToken)
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !originalRequest.url?.includes(ENDPOINTS.AUTH.LOGIN)) {
      originalRequest._retry = true;
      const requestGen = getSessionGeneration();

      try {
        const accessToken = await refreshAccessToken();

        if (requestGen !== getSessionGeneration()) {
          return Promise.reject(new Error('Authentication session invalidated during refresh'));
        }

        axiosClient.defaults.headers.common.Authorization = `Bearer ${accessToken}`;
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }

        return axiosClient(originalRequest);
      } catch (refreshErr) {
        if (requestGen === getSessionGeneration() && lastClearedGeneration !== requestGen) {
          lastClearedGeneration = requestGen;
          await clearSessionOnRefreshFailure();
        }
        return Promise.reject(refreshErr);
      }
    }

    // Informative logging for HTTP status responses (401, 403, 404, 500)
    if (error.response) {
      if (error.response.status !== 404 || !originalRequest?.url?.includes('/views')) {
        console.log(`[API ${error.response.status}] ${(error.response.data as any)?.message || 'Response error'} on ${originalRequest?.url}`);
      }
    }

    return Promise.reject(error);
  }
);
