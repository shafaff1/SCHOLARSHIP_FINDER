import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { AuthDivider, GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, Input, useToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { ensureUserProfile } from '../../lib/api';
import {
  extractOAuthCallbackResult,
  formatSupabaseAuthError,
  getSupabaseClient,
  getSupabaseOnboardingStatus,
  mapSupabaseUserToAuthUser,
  signInWithGoogleOAuth,
} from '../../lib/supabase';

export function LoginPage() {
  const {
    user,
    loading: authLoading,
    onboardingCompleted,
    setAuthenticatedState,
    sessionExpiredNotice,
    clearSessionNotice,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useToast();

  const fromLocation = (location.state as { from?: { pathname?: string; search?: string } } | null)
    ?.from;
  const targetPath =
    fromLocation?.pathname &&
    fromLocation.pathname !== '/login' &&
    fromLocation.pathname !== '/signup'
      ? `${fromLocation.pathname}${fromLocation.search || ''}`
      : '/dashboard';

  const oauthCallback = extractOAuthCallbackResult(
    location.search,
    typeof window !== 'undefined' ? window.location.hash : ''
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');

  useEffect(() => {
    if (oauthCallback.errorMessage) {
      setError(oauthCallback.errorMessage);
      window.history.replaceState(window.history.state, '', location.pathname);
      return;
    }

    if (user) {
      if (oauthCallback.hasCallbackTokens) {
        window.history.replaceState(window.history.state, '', location.pathname);
      }
      navigate(onboardingCompleted ? targetPath : '/profile?onboarding=1', { replace: true });
      return;
    }

    if (oauthCallback.hasCallbackTokens && !authLoading) {
      setError('Google sign-in could not establish an authenticated session. Please try again.');
      window.history.replaceState(window.history.state, '', location.pathname);
    }
  }, [
    user,
    authLoading,
    onboardingCompleted,
    targetPath,
    navigate,
    location.pathname,
    oauthCallback.errorMessage,
    oauthCallback.hasCallbackTokens,
  ]);

  const handleGoogleSignIn = async () => {
    setError('');
    setUnverifiedEmail('');
    setResendMessage('');
    clearSessionNotice();
    setGoogleSubmitting(true);
    try {
      await signInWithGoogleOAuth('/login');
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to start Google sign-in right now.'));
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setUnverifiedEmail('');
    setResendMessage('');
    clearSessionNotice();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        const code = (signInError as { code?: string }).code?.toLowerCase();
        if (code === 'email_not_confirmed' || /email not confirmed/i.test(signInError.message)) {
          setUnverifiedEmail(trimmedEmail);
        }
        setError(formatSupabaseAuthError(signInError, 'Unable to sign in.'));
        return;
      }

      if (!data.user || !data.session) {
        setError('Sign-in could not establish an authenticated session. Please try again.');
        return;
      }

      const mappedUser = mapSupabaseUserToAuthUser(data.user);
      let isCompleted = getSupabaseOnboardingStatus(data.user);
      try {
        const profile = await ensureUserProfile(data.user);
        mappedUser.full_name = profile.full_name || mappedUser.full_name;
        isCompleted = profile.onboarding_completed;
      } catch {
        // Proceed cleanly to onboarding/workspace where DB error banner guides SQL setup if needed
      }

      setAuthenticatedState(mappedUser, isCompleted);
      notify(`Welcome back, ${mappedUser.full_name.split(' ')[0]}.`);
      navigate(isCompleted ? targetPath : '/profile?onboarding=1', { replace: true });
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to sign in.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!unverifiedEmail || resending) return;
    setResending(true);
    setResendMessage('');
    try {
      const supabase = getSupabaseClient();
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: unverifiedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/verify-email`,
        },
      });
      if (resendError) {
        setError(formatSupabaseAuthError(resendError, 'Could not resend verification email.'));
        return;
      }
      setResendMessage(
        'If an unverified account matches this email, a fresh verification link has been sent.'
      );
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Could not resend verification email.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to ScholarFind AI"
      subtitle="Access your Indian scholarship matches, private certificate vault, and application checklists."
      footer={
        <span>
          New to ScholarFind AI?{' '}
          <Link to="/signup" className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline">
            Create an account
          </Link>
        </span>
      }
    >
      <div className="space-y-4">
        {sessionExpiredNotice && (
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 flex items-start gap-2.5 text-xs font-dm text-[#4C5C2D]">
            <AlertCircle className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
            <span>Your session expired or was signed out. Sign in again to continue.</span>
          </div>
        )}

        {oauthCallback.hasCallbackTokens && authLoading && (
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 flex items-center gap-2.5 text-xs font-dm text-[#4C5C2D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#6A7E3F] shrink-0" />
            <span>Completing Google sign-in and loading your profile...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 space-y-2 text-xs font-dm text-[#4C5C2D]">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {unverifiedEmail && (
              <div className="pl-6">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={resending}
                  onClick={handleResend}
                  icon={<Mail className="w-3.5 h-3.5" />}
                >
                  Resend verification email
                </Button>
              </div>
            )}
          </div>
        )}

        {resendMessage && (
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 space-y-1.5 text-xs font-dm text-[#4C5C2D]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
              <span>{resendMessage}</span>
            </div>
          </div>
        )}

        <GoogleAuthButton
          onClick={handleGoogleSignIn}
          loading={googleSubmitting}
          disabled={submitting || resending || (oauthCallback.hasCallbackTokens && authLoading)}
        />

        <AuthDivider />

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email Address"
            type="email"
            autoComplete="email"
            placeholder="you@college.edu.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <div className="space-y-1">
            <PasswordField
              label="Password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex justify-end pt-1">
              <Link
                to="/forgot-password"
                className="text-xs font-dm font-medium text-[#6A7E3F] hover:text-[#4C5C2D]"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={googleSubmitting || (oauthCallback.hasCallbackTokens && authLoading)}
            className="w-full"
          >
            Sign In
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
