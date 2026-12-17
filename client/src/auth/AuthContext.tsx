
import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from 'react';

import {
  allowSessionRefresh,
  blockSessionRefresh,
  registerSessionExpiredHandler,
  setAccessToken,
  waitForPendingRefresh,
} from '../api/axiosClient';

import { authApi } from '../api/resources';
import { logoutAndClear } from './logoutLifecycle';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore existing session using refresh cookie.
  useEffect(() => {
    const unregisterSessionExpiredHandler =
      registerSessionExpiredHandler(() => {
        setAccessToken(null);
        setUser(null);
      });

    authApi
      .refresh()
      .then((r) => {
        allowSessionRefresh();
        setAccessToken(r.data.accessToken);
        setUser(r.data.user);
      })
      .catch(() => {
        blockSessionRefresh();
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => {
        setLoading(false);
      });

    return unregisterSessionExpiredHandler;
  }, []);

  // Login and return the actual user received from backend.
  const login = async (email: string, password: string): Promise<User> => {
    const { data } = await authApi.login(email, password);

    allowSessionRefresh();
    setAccessToken(data.accessToken);
    setUser(data.user);

    return data.user;
  };

  const register = async (
    name: string,
    email: string,
    password: string,
  ) => {
    const { data } = await authApi.register(name, email, password);

    allowSessionRefresh();
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  const logout = async (): Promise<boolean> => {
    blockSessionRefresh();

    return logoutAndClear(
      async () => {
        await waitForPendingRefresh();
        await authApi.logout();
      },
      () => {
        setAccessToken(null);
        setUser(null);
      },
    );
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return ctx;
}
