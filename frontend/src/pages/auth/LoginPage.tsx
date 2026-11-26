import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, Input, useToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, ApiError } from '../../lib/api';

export function LoginPage() {
  const { user, onboardingCompleted, setAuthenticatedState, sessionExpiredNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useToast();

  const fromLocation = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const targetPath =
    fromLocation?.pathname && fromLocation.pathname !== '/login'
      ? `${fromLocation.pathname}${fromLocation.search || ''}`
      : '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [devVerifyLink, setDevVerifyLink] = useState('');

  useEffect(() => {
    if (user) {
      navigate(onboardingCompleted ? targetPath : '/profile?onboarding=1', { replace: true });
    }
  }, [user, onboardingCompleted, targetPath, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setUnverifiedEmail('');
    setResendMessage('');
    clearSessionNotice();

    if (!email.trim() || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.auth.login({ email: email.trim(), password });
      setAuthenticatedState(res.user, res.onboarding_completed);
      notify(`Welcome back, ${res.user.full_name.split(' ')[0]}.`);
      navigate(res.onboarding_completed ? targetPath : '/profile?onboarding=1', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(email.trim());
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!unverifiedEmail) return;
    setResending(true);
    try {
      const res = await api.auth.resendVerification(unverifiedEmail);
      setResendMessage(res.message);
      if (res.dev_verification_link) setDevVerifyLink(res.dev_verification_link);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email.');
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {sessionExpiredNotice && (
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 flex items-start gap-2.5 text-xs font-dm text-[#4C5C2D]">
            <AlertCircle className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
            <span>Your session expired or was signed out. Sign in again to continue.</span>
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
            {devVerifyLink && (
              <Link to={devVerifyLink} className="block pl-6 font-semibold underline text-[#6A7E3F]">
                Verify email now (local dev link)
              </Link>
            )}
          </div>
        )}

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
          className="w-full"
        >
          Sign In
          <ArrowRight className="w-4 h-4" />
        </Button>
      </form>
    </AuthLayout>
  );
}
