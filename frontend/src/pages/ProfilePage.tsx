import React, { useEffect, useState } from 'react';
import { Save, UserCheck } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Button, Card, Input, LoadingDashboard, Select, useToast } from '../components/ui';
import { api, formatCurrency } from '../lib/api';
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
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    api
      .getProfile()
      .then(setProfile)
      .catch((e) => notify(e instanceof Error ? e.message : 'Failed to load profile', 'info'));
  }, [notify]);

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
      notify('Indian student profile saved and all scholarship eligibility verdicts recalculated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save profile', 'info');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Indian Student Academic Profile"
      subtitle="Used exclusively for Central Government, State Government, CSR, and NGO eligibility evaluation"
      studentName={profile?.full_name || 'Kavya Natarajan'}
    >
      {!profile ? (
        <LoadingDashboard />
      ) : (
        <form onSubmit={handleSubmit} className="max-w-5xl space-y-6">
          <Card padding="lg" className="space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[#6A7E3F]/16 pb-3">
              <UserCheck className="w-4 h-4 text-[#6A7E3F]" />
              <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                Personal, Domicile & Academic Details
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Input
                label="Full Name"
                value={profile.full_name}
                onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
              />
              <Input
                label="College / Student Email"
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              />
              <Select
                label="Nationality"
                value={profile.nationality}
                onChange={(e) => setProfile({ ...profile, nationality: e.target.value })}
                options={[
                  { label: 'Indian', value: 'Indian' },
                  { label: 'OCI / Other Resident', value: 'OCI' },
                ]}
              />
              <Select
                label="Indian State (Domicile)"
                value={profile.state}
                onChange={(e) => setProfile({ ...profile, state: e.target.value })}
                options={INDIAN_STATES.map((st) => ({ label: st, value: st }))}
              />
              <Input
                label="District"
                value={profile.district}
                onChange={(e) => setProfile({ ...profile, district: e.target.value })}
              />
              <Input
                label="College / University"
                value={profile.college}
                onChange={(e) => setProfile({ ...profile, college: e.target.value })}
              />
              <Select
                label="Institution Type"
                value={profile.institution_type}
                onChange={(e) => setProfile({ ...profile, institution_type: e.target.value })}
                options={[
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
                  { label: 'UGC / AICTE Recognized', value: 'UGC / AICTE Recognized' },
                  { label: 'AICTE Approved', value: 'AICTE Approved' },
                  { label: 'UGC Recognized', value: 'UGC Recognized' },
                  { label: 'State Technical Board', value: 'State Technical Board' },
                ]}
              />
              <Select
                label="Degree Level"
                value={profile.degree_level}
                onChange={(e) => setProfile({ ...profile, degree_level: e.target.value })}
                options={[
                  { label: 'Class 10 / SSLC', value: 'Class 10 / SSLC' },
                  { label: 'Class 12 / HSC', value: 'Class 12 / HSC' },
                  { label: 'Diploma', value: 'Diploma' },
                  { label: 'UG', value: 'UG' },
                  { label: 'PG', value: 'PG' },
                  { label: 'ITI', value: 'ITI' },
                ]}
              />
              <Select
                label="Course"
                value={profile.course}
                onChange={(e) => setProfile({ ...profile, course: e.target.value })}
                options={[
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
                value={profile.branch}
                onChange={(e) => setProfile({ ...profile, branch: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2.5">
                <Input
                  label="Academic Year"
                  type="number"
                  min={1}
                  max={6}
                  value={profile.academic_year}
                  onChange={(e) =>
                    setProfile({ ...profile, academic_year: Number(e.target.value) || 1 })
                  }
                />
                <Input
                  label="Current Semester"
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
                step="0.1"
                value={profile.marks_10th}
                onChange={(e) => setProfile({ ...profile, marks_10th: Number(e.target.value) })}
              />
              <Input
                label="12th / HSC Marks (%)"
                type="number"
                step="0.1"
                value={profile.marks_12th}
                onChange={(e) => setProfile({ ...profile, marks_12th: Number(e.target.value) })}
              />
              <Input
                label="Current CGPA (Out of 10)"
                type="number"
                step="0.01"
                value={profile.cgpa}
                onChange={(e) => setProfile({ ...profile, cgpa: Number(e.target.value) })}
              />
              <Input
                label="Annual Family Income (₹ INR)"
                type="number"
                hint={`Formatted: ${formatCurrency(profile.family_income_inr || 0)}`}
                value={profile.family_income_inr}
                onChange={(e) =>
                  setProfile({ ...profile, family_income_inr: Number(e.target.value) || 0 })
                }
              />

              <Select
                label="Community / Category (if relevant)"
                value={profile.community_category}
                onChange={(e) => setProfile({ ...profile, community_category: e.target.value })}
                options={[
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
                  { label: 'Female', value: 'Female' },
                  { label: 'Male', value: 'Male' },
                  { label: 'Other', value: 'Other' },
                  { label: 'Prefer not to say', value: '' },
                ]}
              />
              <Select
                label="First-Generation Graduate Status"
                value={profile.first_graduate}
                onChange={(e) => setProfile({ ...profile, first_graduate: e.target.value })}
                options={[
                  { label: 'Yes', value: 'Yes' },
                  { label: 'No', value: 'No' },
                  { label: 'Not specified', value: '' },
                ]}
              />
              <Select
                label="Disability Status (Voluntary)"
                value={profile.disability_status}
                onChange={(e) => setProfile({ ...profile, disability_status: e.target.value })}
                options={[
                  { label: 'None', value: 'None' },
                  { label: 'Yes (40%+ Benchmark)', value: 'Yes (40%+ Benchmark)' },
                  { label: 'Prefer not to specify', value: '' },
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
                Save & Recalculate Indian Eligibility
              </Button>
            </div>
          </Card>
        </form>
      )}
    </AppShell>
  );
}
