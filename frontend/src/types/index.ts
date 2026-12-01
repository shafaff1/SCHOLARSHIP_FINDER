export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  email_verified: boolean;
  created_at: string;
}

export interface PublicOverview {
  total_schemes: number;
  verified_schemes: number;
  featured: Array<{
    id: string;
    name: string;
    provider: string;
    scheme_category: string;
    state_scope: string;
    portal_name: string;
    award_display: string;
    deadline: string;
    description: string;
  }>;
}

export interface StudentProfile {
  user_id: string;
  onboarding_completed: boolean;
  full_name: string;
  email: string;
  nationality: string;
  state: string;
  district: string;
  college: string;
  institution_type: string;
  institution_recognition: string;
  degree_level: string;
  course: string;
  branch: string;
  academic_year: number | null;
  semester: string;
  marks_10th: number | null;
  marks_12th: number | null;
  cgpa: number | null;
  family_income_inr: number | null;
  community_category: string;
  gender: string;
  disability_status: string;
  first_graduate: string;
  special_category: string;
  certificates_available: string[];
  achievements: string;
  updated_at: string;
}

export type EligibilityStatus =
  | 'Eligible'
  | 'Potentially eligible'
  | 'Not eligible'
  | 'More information required'
  | 'Expired'
  | 'Not verified';

export interface Scholarship {
  id: string;
  name: string;
  provider: string;
  scheme_category: string;
  state_scope: string;
  portal_name: string;
  official_url: string;
  submission_mode: string;
  degree_levels: string[];
  courses: string[];
  fields: string[];
  award_amount: number;
  award_display: string;
  deadline: string;
  verified_source: boolean;
  source_domain: string;
  renewal_rule: string;
  description: string;
  required_docs: string[];
  saved: boolean;
  featured: boolean;
  match_percentage: number;
  eligibility_status: EligibilityStatus;
  days_until_deadline: number;
  doc_readiness_percentage: number;
  application_status: string | null;
}

export interface CriteriaItem {
  id: string;
  label: string;
  field: string;
  expected: string;
  actual: string;
  detail: string;
}

export interface MissingInfoItem {
  field: string;
  label: string;
  reason: string;
}

export interface RequiredDocStatus {
  category: string;
  status: string;
  document_title: string | null;
  document_id?: string;
  expiry_date?: string;
  detail: string;
}

export interface EligibilityEvaluation {
  scholarship_id: string;
  match_percentage: number;
  eligibility_status: EligibilityStatus;
  days_until_deadline: number;
  doc_readiness_percentage: number;
  eligible_criteria: CriteriaItem[];
  failed_criteria: CriteriaItem[];
  unknown_criteria: CriteriaItem[];
  missing_info: MissingInfoItem[];
  required_docs_status: RequiredDocStatus[];
  ai_explanation: string;
}

export interface EligibilityDetailResponse {
  scholarship: Omit<
    Scholarship,
    | 'match_percentage'
    | 'eligibility_status'
    | 'days_until_deadline'
    | 'doc_readiness_percentage'
    | 'application_status'
  >;
  evaluation: EligibilityEvaluation;
  profile: StudentProfile;
  application: { id: string; status: string; progress: number } | null;
}

export interface VaultDocument {
  id: string;
  title: string;
  category: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path?: string;
  content_preview: string;
  verification_state: 'Verified' | 'Pending Review' | 'Needs Update';
  expiry_date: string;
  uploaded_at: string;
  notes: string;
}

export interface MissingDocumentRef {
  category: string;
  scholarship_id: string;
  scholarship_name: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: string;
  completed: boolean;
}

export interface TimelineStep {
  stage: string;
  date: string;
  status: 'completed' | 'current' | 'upcoming';
  detail: string;
}

export interface ApplicationItem {
  id: string;
  scholarship_id: string;
  scholarship_name: string;
  provider: string;
  scheme_category: string;
  state_scope: string;
  portal_name: string;
  official_url: string;
  submission_mode: string;
  award_display: string;
  award_amount: number;
  deadline: string;
  verified_source: boolean;
  status:
    | 'Drafting'
    | 'Documents Ready'
    | 'Ready for Manual Portal Submission'
    | 'Submitted (Verified Manually)'
    | 'Awarded';
  progress: number;
  portal_reference: string;
  submitted_at: string;
  next_action: string;
  notes: string;
  checklist: ChecklistItem[];
  timeline: TimelineStep[];
  fillable_summary: Record<string, string>;
  updated_at: string;
}

export interface AutopilotConfig {
  user_id: string;
  active: boolean;
  min_award: number;
  target_degrees: string[];
  preferred_sources: string[];
  auto_discovery: boolean;
  auto_eligibility: boolean;
  auto_doc_check: boolean;
  auto_prepare_checklist: boolean;
  deadline_alert_days: number;
  scan_cadence: string;
  last_scan_at: string;
  next_scan_at: string;
}

export interface AgentTask {
  id: string;
  title: string;
  description: string;
  task_type: string;
  scholarship_id: string;
  status: 'awaiting_approval' | 'completed' | 'dismissed';
  payload: Record<string, string>;
  created_at: string;
  resolved_at: string;
}

export interface AgentLog {
  id: string;
  action_type: string;
  action_title: string;
  scholarship_name: string;
  scholarship_id: string;
  detail: string;
  execution_status: 'Completed' | 'Needs Action' | 'Flagged' | 'In Progress';
  created_at: string;
}

export interface DashboardData {
  profile: StudentProfile;
  stats: {
    discovered: number;
    eligible: number;
    potentially_eligible: number;
    more_info: number;
    ineligible: number;
    applications_in_progress: number;
    total_potential_funding: number;
  };
  document_readiness: {
    total: number;
    verified: number;
    pending: number;
    readiness_percentage: number;
  };
  recommended: Scholarship[];
  upcoming_deadlines: Scholarship[];
  applications: Array<{
    id: string;
    scholarship_id: string;
    scholarship_name: string;
    provider: string;
    portal_name: string;
    award_display: string;
    deadline: string;
    status: string;
    progress: number;
    next_action: string;
  }>;
  autopilot: {
    active: boolean;
    last_scan_at: string;
    next_scan_at: string;
    pending_tasks: number;
  };
  recent_activity: AgentLog[];
  alerts: Array<{
    id: string;
    title: string;
    detail: string;
    link: string;
  }>;
}
