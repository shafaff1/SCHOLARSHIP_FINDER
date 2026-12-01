import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, useToast } from '../../components/ui';
import {
  formatSupabaseAuthError,
  getSupabaseClient,
  isSupabaseConfigured,
  supabase,
  validateStrongPassword,
} from '../../lib/supabase';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useToast();

  const code = searchParams.get('code') || '';
  const tokenHash = searchParams.get('token_hash') || '';
  const queryType = searchParams.get('type') || '';
  const queryErrorDesc = searchParams.get('error_description') || searchParams.get('error') || '';
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const hashErrorDesc = hashParams.get('error_description') || hashParams.get('error') || '';
  const urlError = queryErrorDesc || hashErrorDesc;

  const [checkingSession, setCheckingSession] = useState(!urlError);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(
    urlError
      ? formatSupabaseAuthError({
          message: urlError,
          code: searchParams.get('error_code') || hashParams.get('error_code') || undefined,
        })
      : ''
  );
  const [doneMessage, setDoneMessage] = useState('');

  useEffect(() => {
    if (urlError || !isSupabaseConfigured || !supabase) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    const client = supabase;

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session) {
        setHasRecoverySession(true);
        setCheckingSession(false);
      }
    });

    async function verifyRecoveryLink() {
      try {
        if (code) {
          const { error: exErr } = await client.auth.exchangeCodeForSession(code);
          if (exErr) {
            if (!active) return;
            setError(
              formatSupabaseAuthError(exErr, 'Password reset link is invalid or has expired.')
            );
            return;
          }
        } else if (tokenHash && queryType === 'recovery') {
          const { error: otpErr } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          if (otpErr) {
            if (!active) return;
            setError(
              formatSupabaseAuthError(otpErr, 'Password reset link is invalid or has expired.')
            );
            return;
          }
        }

        const { data, error: sessErr } = await client.auth.getSession();
        if (!active) return;
        if (sessErr) {
          setError(
            formatSupabaseAuthError(sessErr, 'Password reset session could not be verified.')
          );
          return;
        }

        if (data.session) {
          setHasRecoverySession(true);
        } else {
          setError(
            'Your password reset link is missing, expired, or already used. Please request a new reset email.'
          );
        }
      } catch (err) {
        if (!active) return;
        setError(formatSupabaseAuthError(err, 'Password reset link is invalid or expired.'));
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    verifyRecoveryLink();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [code, tokenHash, queryType, urlError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const client = getSupabaseClient();
      const { error: updateErr } = await client.auth.updateUser({ password });
      if (updateErr) {
        setError(formatSupabaseAuthError(updateErr, 'Unable to update password.'));
        return;
      }

      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      setDoneMessage('Password updated successfully. You can now sign in with your new password.');
      notify('Password updated. Sign in with your new credentials.');
      setTimeout(() => navigate('/login', { replace: true }), 1400);
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to update password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Set a new password"
      subtitle="Choose a strong password for your ScholarFind AI student account."
      footer={
        <span>
          Need another link?{' '}
          <Link
            to="/forgot-password"
            className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline"
          >
            Request reset email
          </Link>
        </span>
      }
    >
      {checkingSession ? (
        <div className="py-6 flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#6A7E3F]" />
          <p className="text-sm font-dm text-[#4C5C2D]">Verifying your password reset link...</p>
        </div>
      ) : doneMessage ? (
        <div className="space-y-4">
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-4 flex items-start gap-2.5 text-sm font-dm text-[#4C5C2D]">
            <CheckCircle2 className="w-5 h-5 text-[#6A7E3F] shrink-0 mt-0.5" />
            <span>{doneMessage}</span>
          </div>
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full">
              Continue to Sign In
            </Button>
          </Link>
        </div>
      ) : !hasRecoverySession ? (
        <div className="space-y-4">
          {error && (
            <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          <Link to="/forgot-password" className="block">
            <Button variant="primary" className="w-full">
              Request New Reset Link
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <PasswordField
            label="New Password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showStrength
          />

          <PasswordField
            label="Confirm New Password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={
              confirmPassword && confirmPassword !== password
                ? 'Passwords do not match.'
                : undefined
            }
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            className="w-full"
          >
            Update Password
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
