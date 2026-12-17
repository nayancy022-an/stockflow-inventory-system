import axios from 'axios';
import { createRefreshCoordinator } from './refreshCoordinator';
import type { User } from '../types';

const baseURL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';

export const api = axios.create({ baseURL, withCredentials: true });

// Access token is held in memory (not localStorage) to reduce XSS exposure.
let accessToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export function registerSessionExpiredHandler(handler: () => void) {
  sessionExpiredHandler = handler;
  return () => {
    if (sessionExpiredHandler === handler) sessionExpiredHandler = null;
  };
}

function expireSession() {
  accessToken = null;
  sessionExpiredHandler?.();
}

const refreshCoordinator = createRefreshCoordinator(
  async () => {
    const response = await api.post<{ accessToken: string; user: User }>('/auth/refresh');
    setAccessToken(response.data.accessToken);
    return response;
  },
  expireSession,
);

export const refreshSession = () => refreshCoordinator.refresh();
export const blockSessionRefresh = () => refreshCoordinator.block();
export const allowSessionRefresh = () => refreshCoordinator.allow();
export const waitForPendingRefresh = () => refreshCoordinator.waitForPending();

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthRequest = original?.url?.includes('/auth/');

    if (
      error.response?.status === 401 &&
      original?._retry &&
      !isAuthRequest
    ) {
      blockSessionRefresh();
      expireSession();
      return Promise.reject(error);
    }

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !isAuthRequest
    ) {
      original._retry = true;
      try {
        const response = await refreshSession();
        const token = response.data.accessToken;
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  },
);
