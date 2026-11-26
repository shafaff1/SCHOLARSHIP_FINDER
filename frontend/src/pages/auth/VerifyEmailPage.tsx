import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button, Input } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import {
  formatSupabaseAuthError,
  getSupabaseOnboardingStatus,
  isSupabaseConfigured,
  mapSupabaseUserToAuthUser,
  supabase,
} from '../../lib/supabase';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticatedState } = useAuth();
  const token = searchParams.get('token') || '';
  const code = searchParams.get('code') || '';
  const queryErrorDesc = searchParams.get('error_description') || searchParams.get('error') || '';
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const hashErrorDesc = hashParams.get('error_description') || hashParams.get('error') || '';
  const hasSupabaseCallback = Boolean(
    code || hashParams.get('access_token') || hashParams.get('type') === 'signup'
  );
  const urlError = queryErrorDesc || hashErrorDesc;

  const [status, setStatus] = useState<'verifying' | 'verified' | 'idle' | 'error'>(
    urlError ? 'error' : token || hasSupabaseCallback ? 'verifying' : 'idle'
  );
  const [message, setMessage] = useState(
    urlError ? formatSupabaseAuthError({ message: urlError, code: searchParams.get('error_code') || hashParams.get('error_code') || undefined }) : ''
  );
  const [nextRoute, setNextRoute] = useState('/dashboard');
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [devLink, setDevLink] = useState('');

  useEffect(() => {
    if (urlError) {
      setStatus('error');
      return;
    }

    if (token) {
      api.auth
        .verifyEmail(token)
        .then((res) => {
          setStatus('verified');
          setMessage(res.message);
          setAuthenticatedState(res.user, res.onboarding_completed);
          setNextRoute(res.onboarding_completed ? '/dashboard' : '/profile?onboarding=1');
        })
        .catch((err) => {
          setStatus('error');
          setMessage(err instanceof Error ? err.message : 'Verification link is invalid or expired.');
        });
      return;
    }

    if (!isSupabaseConfigured || !supabase) return;

    let active = true;
    const client = supabase;

    async function completeSupabaseVerification() {
      try {
        if (code) {
          const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            if (!active) return;
            setStatus('error');
            setMessage(
              formatSupabaseAuthError(exchangeError, 'Verification link is invalid or expired.')
            );
            return;
          }
        }

        const { data, error: sessionError } = await client.auth.getSession();
        if (!active) return;

        if (sessionError) {
          setStatus('error');
          setMessage(
            formatSupabaseAuthError(sessionError, 'Verification link is invalid or expired.')
          );
          return;
        }

        if (data.session?.user) {
          const isCompleted = getSupabaseOnboardingStatus(data.session.user);
          setAuthenticatedState(mapSupabaseUserToAuthUser(data.session.user), isCompleted);
          setStatus('verified');
          setMessage('Your email address has been verified.');
          setNextRoute(isCompleted ? '/dashboard' : '/profile?onboarding=1');
        } else if (hasSupabaseCallback) {
          setStatus('error');
          setMessage('Verification link could not establish a session. Please try signing in or request a new link.');
        }
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setMessage(formatSupabaseAuthError(err, 'Verification link is invalid or expired.'));
      }
    }

    if (hasSupabaseCallback) {
      completeSupabaseVerification();
    }

    return () => {
      active = false;
    };
  }, [token, code, urlError, hasSupabaseCallback, setAuthenticatedState]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResending(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error: resendError } = await supabase.auth.resend({
          type: 'signup',
          email: resendEmail.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/verify-email`,
          },
        });
        if (resendError) {
          setMessage(formatSupabaseAuthError(resendError, 'Could not resend verification link.'));
        } else {
          setMessage(
            'If an unverified account exists for this email, a fresh verification link has been sent.'
          );
        }
        return;
      }

      const res = await api.auth.resendVerification(resendEmail.trim());
      setMessage(res.message);
      if (res.dev_verification_link) setDevLink(res.dev_verification_link);
    } catch (err) {
      setMessage(formatSupabaseAuthError(err, 'Could not resend verification link.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Email verification"
      subtitle="Confirming your student email address keeps your ScholarFind AI workspace protected."
      footer={
        <Link to="/login" className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline">
          Back to Sign In
        </Link>
      }
    >
      {status === 'verifying' && (
        <div className="py-6 flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#6A7E3F]" />
          <p className="text-sm font-dm text-[#4C5C2D]">Verifying your email address...</p>
        </div>
      )}

      {status === 'verified' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-4 flex items-start gap-2.5 text-sm font-dm text-[#4C5C2D]">
            <CheckCircle2 className="w-5 h-5 text-[#6A7E3F] shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
          <Button variant="primary" className="w-full" onClick={() => navigate(nextRoute)}>
            Continue to Workspace
          </Button>
        </div>
      )}

      {(status === 'error' || status === 'idle') && (
        <div className="space-y-4">
          {message && (
            <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          {devLink && (
            <Link
              to={devLink}
              className="block text-xs font-dm font-semibold text-[#6A7E3F] underline"
            >
              Open verification link now
            </Link>
          )}

          <form onSubmit={handleResend} className="space-y-3">
            <Input
              label="Resend Verification Link"
              type="email"
              placeholder="Enter your registered email"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              loading={resending}
              className="w-full"
              icon={<Mail className="w-4 h-4" />}
            >
              Send Verification Link
            </Button>
          </form>
        </div>
      )}
    </AuthLayout>
  );
}
