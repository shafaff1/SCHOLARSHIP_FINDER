import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthUser } from '../types';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const rawPublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

function isValidUrl(url: string): boolean {
  if (!url || url.includes('your-project-ref')) return false;
  return /^https?:\/\/.+/i.test(url);
}

function isValidKey(key: string): boolean {
  if (!key) return false;
  if (key.includes('your_publishable_key') || key.includes('your_key_here')) return false;
  return true;
}

export function getMissingSupabaseEnvVars(): string[] {
  const missing: string[] = [];
  if (!isValidUrl(rawUrl)) missing.push('VITE_SUPABASE_URL');
  if (!isValidKey(rawPublishableKey)) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  return missing;
}

export const supabaseUrl = rawUrl;
export const missingSupabaseEnvVars = getMissingSupabaseEnvVars();
export const isSupabaseConfigured = missingSupabaseEnvVars.length === 0;

export function createConfiguredSupabaseClient(
  url: string,
  publishableKey: string
): SupabaseClient {
  if (!isValidUrl(url)) {
    throw new Error('Missing or invalid VITE_SUPABASE_URL environment variable.');
  }
  if (!isValidKey(publishableKey)) {
    throw new Error('Missing or invalid VITE_SUPABASE_PUBLISHABLE_KEY environment variable.');
  }

  return createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createConfiguredSupabaseClient(rawUrl, rawPublishableKey)
  : null;

if (!isSupabaseConfigured) {
  console.error(
    `[ScholarFind AI] Supabase client could not initialize. Missing or invalid environment variable(s): ${missingSupabaseEnvVars.join(
      ', '
    )}. Check frontend/.env.local (local) or Netlify Site settings -> Environment variables (production).`
  );
}

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      `Supabase client is not initialized because ${missingSupabaseEnvVars.join(
        ' and '
      )} ${missingSupabaseEnvVars.length > 1 ? 'are' : 'is'} missing or invalid.`
    );
  }
  return supabase;
}

export async function checkSupabaseInitialization(): Promise<{
  initialized: boolean;
  hasSession: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      initialized: false,
      hasSession: false,
      error: `Missing environment variable(s): ${missingSupabaseEnvVars.join(', ')}`,
    };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      return { initialized: true, hasSession: false, error: error.message };
    }
    return { initialized: true, hasSession: Boolean(data.session) };
  } catch (err) {
    return {
      initialized: false,
      hasSession: false,
      error: err instanceof Error ? err.message : 'Unexpected Supabase initialization error.',
    };
  }
}

export function getSupabaseOnboardingStatus(supabaseUser: User): boolean {
  return Boolean(supabaseUser.user_metadata?.onboarding_completed);
}

export function mapSupabaseUserToAuthUser(supabaseUser: User): AuthUser {
  const fullName =
    typeof supabaseUser.user_metadata?.full_name === 'string'
      ? supabaseUser.user_metadata.full_name.trim()
      : typeof supabaseUser.user_metadata?.name === 'string'
      ? supabaseUser.user_metadata.name.trim()
      : '';
  const email = supabaseUser.email ?? '';

  return {
    id: supabaseUser.id,
    full_name: fullName || email.split('@')[0] || 'Student',
    email,
    email_verified: Boolean(supabaseUser.email_confirmed_at || supabaseUser.confirmed_at),
    created_at: supabaseUser.created_at,
  };
}

export function validateStrongPassword(password: string): string | null {
  if (
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password)
  ) {
    return 'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
  }
  return null;
}

export function formatSupabaseAuthError(
  error: unknown,
  fallback = 'Unable to complete the authentication request.'
): string {
  if (!error) return fallback;

  const errObj =
    typeof error === 'object' ? (error as { code?: string; status?: number; message?: string }) : null;
  const code = errObj?.code?.toLowerCase();
  const status = errObj?.status;
  const message =
    error instanceof Error
      ? error.message.trim()
      : typeof errObj?.message === 'string'
      ? errObj.message.trim()
      : typeof error === 'string'
      ? error.trim()
      : '';

  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return 'Incorrect email address or password. Please check your credentials and try again.';
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return 'Please verify your email address before signing in. You can resend the confirmation link below.';
  }
  if (code === 'same_password') {
    return 'New password must be different from your current password.';
  }
  if (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    code === 'identity_already_exists' ||
    /already\s+(registered|exists)/i.test(message)
  ) {
    return 'An account with this email already exists. Please sign in or reset your password.';
  }
  if (code === 'weak_password') {
    return (
      message ||
      'Password is too weak. Use at least 8 characters including uppercase, lowercase, and a number.'
    );
  }
  if (code === 'email_address_invalid') {
    return 'Please enter a valid email address.';
  }
  if (code === 'email_address_not_authorized') {
    return 'This email address cannot receive confirmation emails with the current Supabase email settings.';
  }
  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    status === 429
  ) {
    return 'Too many requests right now. Please wait a few minutes before trying again.';
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled') {
    return 'Email registration is currently disabled in Supabase Authentication settings.';
  }
  if (code === 'otp_expired' || /expired/i.test(message)) {
    return 'This verification or reset link has expired. Please request a fresh email link.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Unable to connect to Supabase Authentication. Check your internet connection and Supabase configuration.';
  }

  return message || fallback;
}
