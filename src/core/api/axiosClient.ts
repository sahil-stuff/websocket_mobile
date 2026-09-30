import axios, { InternalAxiosRequestConfig, AxiosError } from 'axios';
import { API_BASE_URL, getApiBaseUrl, rotateToNextCandidateUrl, probeAndSelectActiveEndpoint, CANDIDATE_API_URLS, ENDPOINTS } from './endpoints';
import { getSecureItem, setSecureItem, removeSecureItem } from '../storage/secureStore';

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
    const token = await getSecureItem('accessToken');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Silent Token Refresh & Network Failover
let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (error: Error) => void }> = [];

const processQueue = (error: Error | null, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

axiosClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean; _networkRetryCount?: number };

    // Real TCP Network Connection Failures (Server offline or port unreachable)
    const isRealNetworkError = !error.response && (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK' || error.message?.includes('Network Error'));

    if (isRealNetworkError) {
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

    // 401 Silent Token Refresh
    if (error.response?.status === 401 && !originalRequest._retry && !originalRequest.url?.includes(ENDPOINTS.AUTH.LOGIN)) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            return axiosClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await getSecureItem('refreshToken');
        if (!refreshToken) {
          await removeSecureItem('accessToken');
          delete axiosClient.defaults.headers.common.Authorization;
          return Promise.reject(error);
        }

        const res = await axios.post(`${getApiBaseUrl()}${ENDPOINTS.AUTH.REFRESH}`, {
          refreshToken,
        });

        const { accessToken, refreshToken: newRefreshToken } = res.data.data || res.data;
        await setSecureItem('accessToken', accessToken);
        if (newRefreshToken) {
          await setSecureItem('refreshToken', newRefreshToken);
        }

        axiosClient.defaults.headers.common.Authorization = `Bearer ${accessToken}`;
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }
        processQueue(null, accessToken);

        return axiosClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr as Error, null);
        await removeSecureItem('accessToken');
        await removeSecureItem('refreshToken');
        delete axiosClient.defaults.headers.common.Authorization;
        try {
          const { socketClient } = require('../socket/socketClient');
          socketClient.disconnect();
        } catch {}
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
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
