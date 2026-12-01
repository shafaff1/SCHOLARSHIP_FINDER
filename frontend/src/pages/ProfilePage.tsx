import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PasswordField } from '../components/auth/PasswordField';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, ErrorState, Input, LoadingDashboard, Select, useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, formatCurrency } from '../lib/api';
import { formatSupabaseAuthError, getSupabaseClient, validateStrongPassword } from '../lib/supabase';
import type { StudentProfile } from '../types';

const INDIAN_STATES = [
  'Tamil Nadu',
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Delhi',
  'Gujarat',
  'Karnataka',
  'Kerala',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Telangana',
  'Uttar Pradesh',
  'West Bengal',
];

const CERTIFICATE_LIST = [
  'Income Certificate',
  'Community Certificate',
  'Caste Certificate',
  'Bonafide Certificate',
  'First Graduate Certificate',
  'Domicile Certificate',
  'Disability Certificate',
  '10th Marksheet',
  '12th Marksheet',
  'Bank Passbook',
  'Aadhaar',
];

export function ProfilePage() {
  const [searchParams] = useSearchParams();
  const isOnboarding = searchParams.get('onboarding') === '1';
  const navigate = useNavigate();
  const { user, setOnboardingCompleted, refreshAuth, logout, logoutAll } = useAuth();
  const { notify } = useToast();

  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  // Account & Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [pwMessage, setPwMessage] = useState('');
  const [pwError, setPwError] = useState('');
  const [resendingVerify, setResendingVerify] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.getProfile();
      setProfile(res);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load profile';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const toggleCertificate = (cert: string) => {
    if (!profile) return;
    const exists = profile.certificates_available.includes(cert);
    const next = exists
      ? profile.certificates_available.filter((c) => c !== cert)
      : [...profile.certificates_available, cert];
    setProfile({ ...profile, certificates_available: next });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const updated = await api.updateProfile(profile);
      setProfile(updated);
      setOnboardingCompleted(updated.onboarding_completed);
      await refreshAuth();

      if (updated.onboarding_completed) {
        notify('Indian student profile saved and scholarship eligibility evaluated.');
        if (isOnboarding) {
          navigate('/dashboard', { replace: true });
        }
      } else {
        notify(
          'Profile saved. Fill State, College, Degree, Course, 12th Marks, and Annual Income (₹) to finish onboarding.',
          'info'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save profile', 'info');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwMessage('');

    if (!currentPassword) {
      setPwError('Enter your current password to verify your identity.');
      return;
    }
    const pwErr = validateStrongPassword(newPassword);
    if (pwErr) {
      setPwError(pwErr);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    if (!user?.email) {
      setPwError('No verified account email found for this session.');
      return;
    }

    setChangingPw(true);
    try {
      const supabase = getSupabaseClient();
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (verifyErr) {
        setPwError('Current password is incorrect.');
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setPwError(formatSupabaseAuthError(updateErr, 'Could not change password.'));
        return;
      }

      setPwMessage('Password updated cleanly.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      notify('Password updated cleanly.');
    } catch (err) {
      setPwError(formatSupabaseAuthError(err, 'Could not change password.'));
    } finally {
      setChangingPw(false);
    }
  };

  const handleResendVerify = async () => {
    if (!user?.email) return;
    setResendingVerify(true);
    try {
      const supabase = getSupabaseClient();
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
        options: {
          emailRedirectTo: `${window.location.origin}/verify-email`,
        },
      });
      if (resendErr) {
        notify(formatSupabaseAuthError(resendErr, 'Failed to send verification email'), 'info');
        return;
      }
      notify('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      notify(formatSupabaseAuthError(err, 'Failed to send verification email'), 'info');
    } finally {
      setResendingVerify(false);
    }
  };

  return (
    <AppShell
      title={
        isOnboarding || (profile && !profile.onboarding_completed)
          ? 'Complete Your Indian Student Profile'
          : 'Student Profile & Account Security'
      }
      subtitle="Used exclusively for Central Government, State Government, CSR, and NGO eligibility evaluation"
      studentName={profile?.full_name || user?.full_name}
    >
      {loading ? (
        <LoadingDashboard />
      ) : loadError || !profile ? (
        <ErrorState
          title="Unable to load your student profile"
          message={loadError || 'Profile data could not be loaded from Supabase.'}
          onRetry={loadProfile}
        />
      ) : (
        <div className="max-w-5xl space-y-6">
          {!profile.onboarding_completed && (
            <Card tone="tinted" padding="md" className="border-dashed space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-montserrat font-semibold text-[#4C5C2D]">
                <AlertCircle className="w-4 h-4 text-[#6A7E3F]" />
                Onboarding Step — Required for Accurate Scholarship Matching
              </div>
              <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/78">
                Complete your Indian state, college/institution, degree level, course, Class 12 marks,
                and annual family income in INR (₹) below, then save to unlock your Command Center.
              </p>
            </Card>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <Card padding="lg" className="space-y-5">
              <div className="flex items-center gap-2.5 border-b border-[#6A7E3F]/16 pb-3">
                <UserCheck className="w-4 h-4 text-[#6A7E3F]" />
                <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Personal, Domicile & Academic Details
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Input
                  label="Full Name *"
                  value={profile.full_name}
                  onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                />
                <Input
                  label="Registered Email"
                  type="email"
                  value={profile.email}
                  disabled
                  hint="Linked to your authenticated account"
                />
                <Select
                  label="Nationality *"
                  value={profile.nationality}
                  onChange={(e) => setProfile({ ...profile, nationality: e.target.value })}
                  options={[
                    { label: 'Indian', value: 'Indian' },
                    { label: 'OCI / Other Resident', value: 'OCI' },
                  ]}
                />
                <Select
                  label="Indian State (Domicile) *"
                  value={profile.state}
                  onChange={(e) => setProfile({ ...profile, state: e.target.value })}
                  options={[
                    { label: 'Select your state...', value: '' },
                    ...INDIAN_STATES.map((st) => ({ label: st, value: st })),
                  ]}
                />
                <Input
                  label="District"
                  placeholder="e.g. Chennai"
                  value={profile.district}
                  onChange={(e) => setProfile({ ...profile, district: e.target.value })}
                />
                <Input
                  label="College / Institution *"
                  placeholder="e.g. Anna University / NIT Trichy"
                  value={profile.college}
                  onChange={(e) => setProfile({ ...profile, college: e.target.value })}
                />
                <Select
                  label="Institution Type"
                  value={profile.institution_type}
                  onChange={(e) => setProfile({ ...profile, institution_type: e.target.value })}
                  options={[
                    { label: 'Select type...', value: '' },
                    { label: 'Government', value: 'Government' },
                    { label: 'Government-Aided', value: 'Government-Aided' },
                    { label: 'Private Recognized', value: 'Private Recognized' },
                  ]}
                />
                <Select
                  label="Institution Recognition"
                  value={profile.institution_recognition}
                  onChange={(e) =>
                    setProfile({ ...profile, institution_recognition: e.target.value })
                  }
                  options={[
                    { label: 'Select recognition...', value: '' },
                    { label: 'UGC / AICTE Recognized', value: 'UGC / AICTE Recognized' },
                    { label: 'AICTE Approved', value: 'AICTE Approved' },
                    { label: 'UGC Recognized', value: 'UGC Recognized' },
                    { label: 'State Technical Board', value: 'State Technical Board' },
                  ]}
                />
                <Select
                  label="Degree Level *"
                  value={profile.degree_level}
                  onChange={(e) => setProfile({ ...profile, degree_level: e.target.value })}
                  options={[
                    { label: 'Select degree level...', value: '' },
                    { label: 'Class 10 / SSLC', value: 'Class 10 / SSLC' },
                    { label: 'Class 12 / HSC', value: 'Class 12 / HSC' },
                    { label: 'Diploma', value: 'Diploma' },
                    { label: 'UG', value: 'UG' },
                    { label: 'PG', value: 'PG' },
                    { label: 'ITI', value: 'ITI' },
                  ]}
                />
                <Select
                  label="Course *"
                  value={profile.course}
                  onChange={(e) => setProfile({ ...profile, course: e.target.value })}
                  options={[
                    { label: 'Select course...', value: '' },
                    { label: 'B.E.', value: 'B.E.' },
                    { label: 'B.Tech', value: 'B.Tech' },
                    { label: 'B.Sc', value: 'B.Sc' },
                    { label: 'B.Com', value: 'B.Com' },
                    { label: 'B.A.', value: 'B.A.' },
                    { label: 'MBBS', value: 'MBBS' },
                    { label: 'Polytechnic', value: 'Polytechnic' },
                    { label: 'ITI', value: 'ITI' },
                    { label: 'M.E. / M.Tech', value: 'M.E. / M.Tech' },
                    { label: 'M.Sc', value: 'M.Sc' },
                  ]}
                />
                <Input
                  label="Branch / Stream"
                  placeholder="e.g. Computer Science"
                  value={profile.branch}
                  onChange={(e) => setProfile({ ...profile, branch: e.target.value })}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <Input
                    label="Academic Year"
                    type="number"
                    min={1}
                    max={6}
                    placeholder="e.g. 2"
                    value={profile.academic_year ?? ''}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        academic_year: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                  />
                  <Input
                    label="Semester"
                    placeholder="e.g. Sem 4"
                    value={profile.semester}
                    onChange={(e) => setProfile({ ...profile, semester: e.target.value })}
                  />
                </div>
              </div>
            </Card>

            <Card padding="lg" className="space-y-5">
              <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D] border-b border-[#6A7E3F]/16 pb-3">
                Marks, Income (₹) & Scheme Eligibility Categories
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Input
                  label="10th / SSLC Marks (%)"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  placeholder="e.g. 94.2"
                  value={profile.marks_10th ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      marks_10th: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Input
                  label="12th / HSC Marks (%) *"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  placeholder="e.g. 91.8"
                  value={profile.marks_12th ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      marks_12th: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Input
                  label="Current CGPA (Out of 10)"
                  type="number"
                  min={0}
                  max={10}
                  step="0.01"
                  placeholder="e.g. 8.85"
                  value={profile.cgpa ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      cgpa: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <Input
                  label="Annual Family Income (₹ INR) *"
                  type="number"
                  min={0}
                  placeholder="e.g. 220000"
                  hint={`Formatted: ${formatCurrency(profile.family_income_inr)}`}
                  value={profile.family_income_inr ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      family_income_inr:
                        e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />

                <Select
                  label="Community / Category (if relevant)"
                  value={profile.community_category}
                  onChange={(e) => setProfile({ ...profile, community_category: e.target.value })}
                  options={[
                    { label: 'Select category...', value: '' },
                    { label: 'General / OC', value: 'General' },
                    { label: 'OBC', value: 'OBC' },
                    { label: 'BC', value: 'BC' },
                    { label: 'MBC', value: 'MBC' },
                    { label: 'DNC', value: 'DNC' },
                    { label: 'SC', value: 'SC' },
                    { label: 'ST', value: 'ST' },
                    { label: 'SCC', value: 'SCC' },
                    { label: 'EWS', value: 'EWS' },
                  ]}
                />
                <Select
                  label="Gender (only for gender-specific schemes)"
                  value={profile.gender}
                  onChange={(e) => setProfile({ ...profile, gender: e.target.value })}
                  options={[
                    { label: 'Not specified', value: '' },
                    { label: 'Female', value: 'Female' },
                    { label: 'Male', value: 'Male' },
                    { label: 'Other', value: 'Other' },
                  ]}
                />
                <Select
                  label="First-Generation Graduate Status"
                  value={profile.first_graduate}
                  onChange={(e) => setProfile({ ...profile, first_graduate: e.target.value })}
                  options={[
                    { label: 'Not specified', value: '' },
                    { label: 'Yes', value: 'Yes' },
                    { label: 'No', value: 'No' },
                  ]}
                />
                <Select
                  label="Disability Status (Voluntary)"
                  value={profile.disability_status}
                  onChange={(e) => setProfile({ ...profile, disability_status: e.target.value })}
                  options={[
                    { label: 'Not specified', value: '' },
                    { label: 'None', value: 'None' },
                    { label: 'Yes (40%+ Benchmark)', value: 'Yes (40%+ Benchmark)' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Special Welfare Category (e.g. AICTE Swanath)"
                  value={profile.special_category}
                  onChange={(e) => setProfile({ ...profile, special_category: e.target.value })}
                  options={[
                    { label: 'Not declared / Unknown', value: '' },
                    { label: 'None', value: 'None' },
                    { label: 'Orphan', value: 'Orphan' },
                    { label: 'Armed Forces / CPMF Martyr Ward', value: 'Armed Forces Martyr Ward' },
                  ]}
                />
                <Input
                  label="Academic Achievements"
                  placeholder="e.g. Merit rank holder, Olympiad finalist"
                  value={profile.achievements}
                  onChange={(e) => setProfile({ ...profile, achievements: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-dm font-semibold text-[#4C5C2D]">
                  Government Certificates Available
                </span>
                <div className="flex flex-wrap gap-2">
                  {CERTIFICATE_LIST.map((cert) => {
                    const active = profile.certificates_available.includes(cert);
                    return (
                      <button
                        key={cert}
                        type="button"
                        onClick={() => toggleCertificate(cert)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-dm font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-[#6A7E3F] text-[#FBF6F6] border-[#6A7E3F]'
                            : 'bg-[#FBF6F6] text-[#4C5C2D] border-[#6A7E3F]/25'
                        }`}
                      >
                        {cert}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-[#6A7E3F]/14">
                <Button type="submit" variant="primary" loading={saving} icon={<Save className="w-4 h-4" />}>
                  {profile.onboarding_completed
                    ? 'Save & Recalculate Eligibility'
                    : 'Save & Continue to Command Center'}
                </Button>
              </div>
            </Card>
          </form>

          {/* Account & Security Section */}
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#6A7E3F]/16 pb-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#6A7E3F]" />
                <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Account & Session Security
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={user?.email_verified ? 'primary' : 'dashed'}>
                  {user?.email_verified ? 'Email Verified' : 'Email Unverified'}
                </Badge>
                {!user?.email_verified && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={resendingVerify}
                    onClick={handleResendVerify}
                    icon={<Mail className="w-3.5 h-3.5" />}
                  >
                    Verify Email
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form onSubmit={handlePasswordChange} className="lg:col-span-7 space-y-3.5">
                <h3 className="text-sm font-montserrat font-semibold text-[#4C5C2D] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#6A7E3F]" />
                  Change Password
                </h3>

                {pwError && (
                  <div className="rounded-lg bg-[#4C5C2D]/[0.08] border border-[#4C5C2D]/30 p-3 text-xs font-dm text-[#4C5C2D]">
                    {pwError}
                  </div>
                )}
                {pwMessage && (
                  <div className="rounded-lg bg-[#6A7E3F]/[0.08] border border-[#6A7E3F]/30 p-3 flex items-center gap-2 text-xs font-dm text-[#4C5C2D]">
                    <CheckCircle2 className="w-4 h-4 text-[#6A7E3F]" />
                    {pwMessage}
                  </div>
                )}

                <PasswordField
                  label="Current Password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <PasswordField
                    label="New Password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    showStrength
                  />
                  <PasswordField
                    label="Confirm New Password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="secondary" size="sm" loading={changingPw}>
                  Update Password
                </Button>
              </form>

              <div className="lg:col-span-5 rounded-xl bg-[#6A7E3F]/[0.05] border border-[#6A7E3F]/20 p-4 space-y-3">
                <h3 className="text-sm font-montserrat font-semibold text-[#4C5C2D]">
                  Active Sessions
                </h3>
                <p className="text-xs font-dm text-[#4C5C2D]/75 leading-relaxed">
                  Your account session is authenticated by Supabase Auth and scoped by PostgreSQL
                  Row Level Security. Sign out on this device or revoke all active sessions across
                  browsers.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await logout();
                      navigate('/login', { replace: true });
                    }}
                    icon={<LogOut className="w-3.5 h-3.5" />}
                  >
                    Sign Out
                  </Button>
                  <Button
                    type="button"
                    variant="deep"
                    size="sm"
                    onClick={async () => {
                      await logoutAll();
                      navigate('/login', { replace: true });
                    }}
                  >
                    Sign Out All Devices
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
