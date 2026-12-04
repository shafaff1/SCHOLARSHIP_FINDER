import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { AuthDivider, GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, Input, Modal, useToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { ensureUserProfile } from '../../lib/api';
import {
  extractOAuthCallbackResult,
  formatSupabaseAuthError,
  getSupabaseClient,
  getSupabaseOnboardingStatus,
  mapSupabaseUserToAuthUser,
  signInWithGoogleOAuth,
  validateStrongPassword,
} from '../../lib/supabase';

export function SignupPage() {
  const { user, loading: authLoading, onboardingCompleted, setAuthenticatedState } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useToast();

  const oauthCallback = extractOAuthCallbackResult(
    location.search,
    typeof window !== 'undefined' ? window.location.hash : ''
  );

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState('');
  const [error, setError] = useState('');
  const [pendingVerify, setPendingVerify] = useState<{
    message: string;
    email: string;
  } | null>(null);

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
      navigate(onboardingCompleted ? '/dashboard' : '/profile?onboarding=1', { replace: true });
      return;
    }

    if (oauthCallback.hasCallbackTokens && !authLoading) {
      setError('Google authentication could not establish a session. Please try again.');
      window.history.replaceState(window.history.state, '', location.pathname);
    }
  }, [
    user,
    authLoading,
    onboardingCompleted,
    navigate,
    location.pathname,
    oauthCallback.errorMessage,
    oauthCallback.hasCallbackTokens,
  ]);

  const handleGoogleSignup = async () => {
    setError('');
    setResendNotice('');
    setGoogleSubmitting(true);
    try {
      await signInWithGoogleOAuth('/signup');
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to start Google sign-up right now.'));
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResendNotice('');

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please accept the Terms & Privacy Policy before registering.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const emailRedirectTo = `${window.location.origin}/verify-email`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo,
          data: {
            full_name: trimmedName,
            terms_accepted: true,
            terms_accepted_at: new Date().toISOString(),
          },
        },
      });

      if (signUpError) {
        setError(formatSupabaseAuthError(signUpError, 'Unable to create account.'));
        return;
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('An account with this email already exists. Please sign in or reset your password.');
        return;
      }

      if (!data.user) {
        setError('Unable to create account. Please try again.');
        return;
      }

      if (!data.session) {
        setPendingVerify({
          message:
            'Account created. Please open the verification link in your email inbox before signing in.',
          email: data.user.email || trimmedEmail,
        });
        notify('Account created. Check your email for the verification link.');
        return;
      }

      const mappedUser = mapSupabaseUserToAuthUser(data.user);
      let isCompleted = getSupabaseOnboardingStatus(data.user);
      try {
        const profile = await ensureUserProfile(data.user);
        mappedUser.full_name = profile.full_name || mappedUser.full_name;
        isCompleted = profile.onboarding_completed;
      } catch {
        // Proceed cleanly; Profile page surfaces exact setup errors if DB isn't initialized yet.
      }
      setAuthenticatedState(mappedUser, isCompleted);
      notify('Account created! Complete your Indian student profile to see eligible awards.');
      navigate(isCompleted ? '/dashboard' : '/profile?onboarding=1', { replace: true });
    } catch (err) {
      setError(formatSupabaseAuthError(err, 'Unable to create account.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerify || resending) return;
    setResending(true);
    setResendNotice('');
    try {
      const supabase = getSupabaseClient();
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: pendingVerify.email,
        options: {
          emailRedirectTo: `${window.location.origin}/verify-email`,
        },
      });
      if (resendError) {
        setResendNotice(formatSupabaseAuthError(resendError, 'Could not resend verification email.'));
        return;
      }
      setResendNotice('A fresh verification link has been sent to your email.');
      notify('Verification email resent.');
    } catch (err) {
      setResendNotice(formatSupabaseAuthError(err, 'Could not resend verification email.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Create your student account"
      subtitle="Build your private Indian scholarship profile and track NSP, State SSP, CSR, and NGO opportunities."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline">
            Sign in
          </Link>
        </span>
      }
    >
      {pendingVerify ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/28 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-montserrat font-semibold text-[#4C5C2D]">
              <Mail className="w-4 h-4 text-[#6A7E3F]" />
              Verify your email address
            </div>
            <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/82 leading-relaxed">
              {pendingVerify.message} Sent to <strong>{pendingVerify.email}</strong>.
            </p>
            {resendNotice && (
              <p className="text-xs font-dm text-[#4C5C2D] leading-relaxed">{resendNotice}</p>
            )}
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resending}
              className="text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline cursor-pointer disabled:opacity-60"
            >
              {resending ? 'Sending verification email...' : 'Resend verification email'}
            </button>
          </div>
          <Link to="/login" className="block">
            <Button variant="secondary" className="w-full">
              Return to Sign In
            </Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {oauthCallback.hasCallbackTokens && authLoading && (
            <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 flex items-center gap-2.5 text-xs font-dm text-[#4C5C2D]">
              <Loader2 className="w-4 h-4 animate-spin text-[#6A7E3F] shrink-0" />
              <span>Completing Google sign-in and setting up your student account...</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/32 p-3 flex items-start gap-2 text-xs font-dm text-[#4C5C2D]">
              <AlertCircle className="w-4 h-4 text-[#4C5C2D] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <GoogleAuthButton
            onClick={handleGoogleSignup}
            loading={googleSubmitting}
            disabled={submitting || (oauthCallback.hasCallbackTokens && authLoading)}
          />

          <AuthDivider label="or sign up with email" />

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Full Name"
              autoComplete="name"
              placeholder="e.g. Aarav Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <Input
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="you@college.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <PasswordField
              label="Password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              showStrength
            />

            <PasswordField
              label="Confirm Password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={
                confirmPassword && confirmPassword !== password
                  ? 'Passwords do not match yet.'
                  : undefined
              }
            />

            <label className="flex items-start gap-2.5 text-xs font-dm text-[#4C5C2D]/85 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 accent-[#6A7E3F]"
              />
              <span>
                I accept the{' '}
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] underline cursor-pointer"
                >
                  Terms of Service & Student Privacy Policy
                </button>
                .
              </span>
            </label>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={googleSubmitting || (oauthCallback.hasCallbackTokens && authLoading)}
              className="w-full"
            >
              Create Account
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>
        </div>
      )}

      <Modal
        open={termsModalOpen}
        onClose={() => setTermsModalOpen(false)}
        title="Terms & Student Privacy Policy"
        subtitle="How ScholarFind AI protects your academic records and Indian scholarship documents"
        maxWidth="max-w-lg"
      >
        <div className="space-y-3 text-xs sm:text-sm font-dm text-[#4C5C2D]/85 leading-relaxed">
          <p>
            <strong>1. Private Student Data:</strong> Your profile details, marks, annual family
            income, and uploaded certificates are strictly isolated to your authenticated user ID
            and are never exposed publicly or shared with third-party advertisers.
          </p>
          <p>
            <strong>2. Transparent Eligibility & Portals:</strong> ScholarFind AI evaluates your
            profile against official Indian scholarship criteria and links to verified portals. You
            are responsible for reviewing and submitting final applications manually on official
            portals such as NSP or State SSP.
          </p>
          <p>
            <strong>3. Security:</strong> Authentication and session tokens are managed securely
            through Supabase Auth, and your database records are isolated behind PostgreSQL Row
            Level Security policies.
          </p>
        </div>
      </Modal>
    </AuthLayout>
  );
}
