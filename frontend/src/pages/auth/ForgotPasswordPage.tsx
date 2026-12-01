import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button, Input } from '../../components/ui';
import { formatSupabaseAuthError, getSupabaseClient } from '../../lib/supabase';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSentMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter the email address registered with your account.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) {
        setError(
          formatSupabaseAuthError(resetError, 'Unable to send password reset instructions.')
        );
        return;
      }
      setSentMessage(
        'If an account exists for that email address, a password reset link has been sent. Please check your inbox and spam folder.'
      );
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to send password reset instructions.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your student email address and we will send a secure password reset link via Supabase Auth."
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
          <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3.5 text-xs sm:text-sm font-dm text-[#4C5C2D]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
              <span>{sentMessage}</span>
            </div>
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
