import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button, Input } from '../../components/ui';
import { api } from '../../lib/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [devResetLink, setDevResetLink] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSentMessage('');
    setDevResetLink('');

    if (!email.trim()) {
      setError('Enter the email address registered with your account.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.auth.forgotPassword(email.trim());
      setSentMessage(res.message);
      if (res.dev_reset_link) setDevResetLink(res.dev_reset_link);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send password reset instructions.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your student email address and we will issue a single-use password reset link valid for 30 minutes."
      footer={
        <span>
          Remembered your password?{' '}
          <Link to="/login" className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline">
            Return to Sign In
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
            <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {sentMessage && (
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3.5 space-y-2 text-xs sm:text-sm font-dm text-[#4C5C2D]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
              <span>{sentMessage}</span>
            </div>
            {devResetLink && (
              <Link
                to={devResetLink}
                className="block pl-6 text-xs font-semibold text-[#6A7E3F] underline"
              >
                Open password reset page (local dev link)
              </Link>
            )}
          </div>
        )}

        <Input
          label="Registered Email Address"
          type="email"
          autoComplete="email"
          placeholder="you@college.edu.in"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
          Send Reset Instructions
          <ArrowRight className="w-4 h-4" />
        </Button>
      </form>
    </AuthLayout>
  );
}
