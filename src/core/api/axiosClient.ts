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
    config.baseURL = getApiBaseUrl();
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

    // Automatic Failover on Network Error or Connection Timeout across candidate URLs
    if (!error.response || error.code === 'ECONNABORTED' || error.message?.includes('Network Error')) {
      const currentRetryCount = originalRequest._networkRetryCount || 0;
      if (originalRequest && currentRetryCount < CANDIDATE_API_URLS.length) {
        originalRequest._networkRetryCount = currentRetryCount + 1;
        await probeAndSelectActiveEndpoint();
        const nextUrl = rotateToNextCandidateUrl();
        originalRequest.baseURL = nextUrl;
        console.log(`[AxiosFailover] Retrying request (${originalRequest._networkRetryCount}/${CANDIDATE_API_URLS.length}) on ${nextUrl}${originalRequest.url}`);
        return axiosClient(originalRequest);
      }
      const activeBaseUrl = getApiBaseUrl();
      console.warn(`[Network Connection Warning] Could not reach server at ${activeBaseUrl}. Verify internet or backend server URL.`);
    }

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
          throw new Error('No refresh token available');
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
    if (error.response?.status !== 404 || !originalRequest?.url?.includes('/views')) {
      const statusStr = error.response?.status ? `${error.response.status}` : 'Network Timeout / Cold Start';
      console.error(`[AxiosError] ${statusStr} on ${originalRequest?.url}`);
    }
    return Promise.reject(error);
  }
);
