import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button, Input } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticatedState } = useAuth();
  const token = searchParams.get('token') || '';

  const [status, setStatus] = useState<'verifying' | 'verified' | 'idle' | 'error'>(
    token ? 'verifying' : 'idle'
  );
  const [message, setMessage] = useState('');
  const [nextRoute, setNextRoute] = useState('/dashboard');
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [devLink, setDevLink] = useState('');

  useEffect(() => {
    if (!token) return;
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
  }, [token, setAuthenticatedState]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResending(true);
    try {
      const res = await api.auth.resendVerification(resendEmail.trim());
      setMessage(res.message);
      if (res.dev_verification_link) setDevLink(res.dev_verification_link);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not resend verification link.');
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
