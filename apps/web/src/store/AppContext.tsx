import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserRole } from '@basilur/shared';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';

export interface UserSession {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
}

export interface WarehouseSummary {
  id: string;
  code: string;
  name: string;
  address: string;
  widthM: number;
  lengthM: number;
  _count?: { locations: number; dockBays: number };
}

interface ToastItem {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'error';
}

interface AppContextValue {
  user: UserSession | null;
  authLoading: boolean;
  warehouses: WarehouseSummary[];
  activeWarehouseId: string;
  setActiveWarehouseId: (id: string) => void;
  refreshWarehouses: () => Promise<void>;
  login: (username: string, pin: string) => Promise<void>;
  logout: () => void;
  toast: (message: string, kind?: 'info' | 'success' | 'error') => void;
  online: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [warehouses, setWarehouses] = useState<WarehouseSummary[]>([]);
  const [activeWarehouseId, setActiveWarehouseId] = useState<string>('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [online, setOnline] = useState<boolean>(navigator.onLine);

  const toast = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshWarehouses = useCallback(async () => {
    try {
      const res = await apiRequest<{ warehouses: WarehouseSummary[] }>('/warehouses');
      setWarehouses(res.warehouses);
      setActiveWarehouseId((cur) => {
        if (cur && res.warehouses.some((w) => w.id === cur)) return cur;
        return res.warehouses[0]?.id ?? '';
      });
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    apiRequest<{ user: UserSession }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        return refreshWarehouses();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthLoading(false));
  }, [refreshWarehouses]);

  const login = useCallback(
    async (username: string, pin: string) => {
      const res = await apiRequest<{ accessToken: string; user: UserSession }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, pin }),
      });
      setStoredToken(res.accessToken);
      setUser(res.user);
      await refreshWarehouses();
      toast(`Signed in as ${res.user.fullName}`, 'success');
    },
    [refreshWarehouses, toast],
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setWarehouses([]);
    setActiveWarehouseId('');
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        warehouses,
        activeWarehouseId,
        setActiveWarehouseId,
        refreshWarehouses,
        login,
        logout,
        toast,
        online,
      }}
    >
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
