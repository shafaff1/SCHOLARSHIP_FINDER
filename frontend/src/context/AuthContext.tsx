import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, registerUnauthorizedHandler } from '../lib/api';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  onboardingCompleted: boolean;
  loading: boolean;
  sessionExpiredNotice: boolean;
  clearSessionNotice: () => void;
  refreshAuth: () => Promise<void>;
  setAuthenticatedState: (user: AuthUser, onboardingCompleted: boolean) => void;
  setOnboardingCompleted: (done: boolean) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  onboardingCompleted: false,
  loading: true,
  sessionExpiredNotice: false,
  clearSessionNotice: () => {},
  refreshAuth: async () => {},
  setAuthenticatedState: () => {},
  setOnboardingCompleted: () => {},
  logout: async () => {},
  logoutAll: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.auth.me();
      setUser(res.user);
      setOnboardingCompleted(res.onboarding_completed);
      setSessionExpiredNotice(false);
    } catch {
      setUser(null);
      setOnboardingCompleted(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser((prev) => {
        if (prev) setSessionExpiredNotice(true);
        return null;
      });
      setOnboardingCompleted(false);
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  const setAuthenticatedState = useCallback((nextUser: AuthUser, completed: boolean) => {
    setUser(nextUser);
    setOnboardingCompleted(completed);
    setSessionExpiredNotice(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } finally {
      setUser(null);
      setOnboardingCompleted(false);
      setSessionExpiredNotice(false);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await api.auth.logoutAll();
    } finally {
      setUser(null);
      setOnboardingCompleted(false);
      setSessionExpiredNotice(false);
    }
  }, []);

  const clearSessionNotice = useCallback(() => setSessionExpiredNotice(false), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        onboardingCompleted,
        loading,
        sessionExpiredNotice,
        clearSessionNotice,
        refreshAuth,
        setAuthenticatedState,
        setOnboardingCompleted,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
