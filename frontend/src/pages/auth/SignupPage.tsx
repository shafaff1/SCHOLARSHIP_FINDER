import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { PasswordField } from '../../components/auth/PasswordField';
import { Button, Input, Modal, useToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';

export function SignupPage() {
  const { user, onboardingCompleted, setAuthenticatedState } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pendingVerify, setPendingVerify] = useState<{
    message: string;
    devLink?: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      navigate(onboardingCompleted ? '/dashboard' : '/profile?onboarding=1', { replace: true });
    }
  }, [user, onboardingCompleted, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter your email address.');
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
      const res = await api.auth.signup({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        confirm_password: confirmPassword,
        accept_terms: acceptTerms,
      });

      if (res.requires_verification) {
        setPendingVerify({
          message: res.message,
          devLink: res.dev_verification_link,
          email: email.trim(),
        });
        notify('Account created. Check your email for the verification link.');
      } else {
        setAuthenticatedState(res.user, res.onboarding_completed);
        notify('Account created! Complete your Indian student profile to see eligible awards.');
        navigate('/profile?onboarding=1', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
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
            {pendingVerify.devLink && (
              <Link
                to={pendingVerify.devLink}
                className="inline-flex items-center gap-1.5 text-xs font-dm font-semibold text-[#6A7E3F] underline"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Open local verification link
              </Link>
            )}
          </div>
          <Link to="/login" className="block">
            <Button variant="secondary" className="w-full">
              Return to Sign In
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
            className="w-full"
          >
            Create Account
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>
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
            <strong>3. Security:</strong> Passwords are hashed using salted cryptographic
            scrypt; sessions are stored in HttpOnly cookies and can be revoked anytime from your
            account security panel.
          </p>
        </div>
      </Modal>
    </AuthLayout>
  );
}
