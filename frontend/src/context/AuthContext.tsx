import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { ensureUserProfile, registerUnauthorizedHandler } from '../lib/api';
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

async function resolveAuthAndProfile(supabaseUser: SupabaseUser): Promise<{
  user: AuthUser;
  onboardingCompleted: boolean;
}> {
  const mapped = mapSupabaseUserToAuthUser(supabaseUser);
  let onboardingCompleted = getSupabaseOnboardingStatus(supabaseUser);
  try {
    const profile = await ensureUserProfile(supabaseUser);
    mapped.full_name = profile.full_name || mapped.full_name;
    onboardingCompleted = profile.onboarding_completed;
  } catch {
    // Keep authenticated user if profiles table isn't ready; UI surfaces clear DB setup guidance.
  }
  return { user: mapped, onboardingCompleted };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      if (!isSupabaseConfigured || !supabase) {
        setUser(null);
        setOnboardingCompleted(false);
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session?.user) {
        setUser(null);
        setOnboardingCompleted(false);
        return;
      }

      const resolved = await resolveAuthAndProfile(data.session.user);
      setUser(resolved.user);
      setOnboardingCompleted(resolved.onboardingCompleted);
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
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session?.user) {
        if (event === 'INITIAL_SESSION') return;
        resolveAuthAndProfile(session.user).then((resolved) => {
          if (!active) return;
          setUser(resolved.user);
          setOnboardingCompleted(resolved.onboardingCompleted);
          setSessionExpiredNotice(false);
          setLoading(false);
        });
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setOnboardingCompleted(false);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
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
    try {
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut({ scope });
      }
    } catch {
      // Clear local auth state even if network sign-out fails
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
