import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, Input, useToast } from '../../components/ui';
import { api } from '../../lib/api';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useToast();

  const urlToken = searchParams.get('token') || '';
  const [token, setToken] = useState(urlToken);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!token.trim()) {
      setError('Password reset token is missing. Request a new reset link.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.auth.resetPassword({
        token: token.trim(),
        password,
        confirm_password: confirmPassword,
      });
      setDoneMessage(res.message);
      notify('Password updated. Sign in with your new credentials.');
      setTimeout(() => navigate('/login', { replace: true }), 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Set a new password"
      subtitle="Choose a strong password for your ScholarFind AI student account. All older sessions will be signed out."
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
      {doneMessage ? (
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
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!urlToken && (
            <Input
              label="Reset Token"
              placeholder="Paste the token from your reset link"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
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
