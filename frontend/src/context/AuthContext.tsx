import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, registerUnauthorizedHandler } from '../lib/api';
import {
  getSupabaseOnboardingStatus,
  isSupabaseConfigured,
  mapSupabaseUserToAuthUser,
  supabase,
} from '../lib/supabase';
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
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.getSession();
        if (!error && data.session?.user) {
          setUser(mapSupabaseUserToAuthUser(data.session.user));
          setOnboardingCompleted(getSupabaseOnboardingStatus(data.session.user));
          setSessionExpiredNotice(false);
          return;
        }
      }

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
    if (!isSupabaseConfigured || !supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setUser(mapSupabaseUserToAuthUser(session.user));
        setOnboardingCompleted(getSupabaseOnboardingStatus(session.user));
        setSessionExpiredNotice(false);
        setLoading(false);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setOnboardingCompleted(false);
        setLoading(false);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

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

  const clearClientSession = useCallback(async (scope: 'local' | 'global') => {
    let hadSupabaseSession = false;
    try {
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        hadSupabaseSession = Boolean(data.session);
        if (hadSupabaseSession) {
          await supabase.auth.signOut({ scope });
        }
      }
      if (!hadSupabaseSession) {
        await (scope === 'global' ? api.auth.logoutAll() : api.auth.logout());
      }
    } catch {
      // Clear local auth state even if sign-out endpoint is unreachable
    } finally {
      setUser(null);
      setOnboardingCompleted(false);
      setSessionExpiredNotice(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await clearClientSession('local');
  }, [clearClientSession]);

  const logoutAll = useCallback(async () => {
    await clearClientSession('global');
  }, [clearClientSession]);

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
