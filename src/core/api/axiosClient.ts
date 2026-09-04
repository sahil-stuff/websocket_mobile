import axios, { InternalAxiosRequestConfig, AxiosError } from 'axios';
import { API_BASE_URL, ENDPOINTS } from './endpoints';
import { getSecureItem, setSecureItem, removeSecureItem } from '../storage/secureStore';

export const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Request Interceptor: Attach bearer token from SecureStore
axiosClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await getSecureItem('accessToken');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Silent Token Refresh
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
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (!error.response) {
      console.warn(`[Network Connection Warning] Could not reach server at ${API_BASE_URL}. Verify internet or backend server URL.`);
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

        const res = await axios.post(`${API_BASE_URL}${ENDPOINTS.AUTH.REFRESH}`, {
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
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }
    if (error.response?.status !== 404 || !originalRequest?.url?.includes('/views')) {
      console.error(`[AxiosError] ${error.response?.status} on ${originalRequest?.url}`);
    }
    return Promise.reject(error);
  }
);
