import type { User as SupabaseUser } from '@supabase/supabase-js';
import type {
  AgentLog,
  AgentTask,
  ApplicationItem,
  AutopilotConfig,
  ChecklistItem,
  DashboardData,
  EligibilityDetailResponse,
  MissingDocumentRef,
  PublicOverview,
  Scholarship,
  StudentProfile,
  TimelineStep,
  VaultDocument,
} from '../types';
import {
  computeOnboardingCompleted,
  enrichScholarship,
  evaluateScholarship,
  formatInrAmount,
  type RawScholarshipRecord,
  type ScholarshipCriterionRule,
} from './eligibilityEngine';
import { getSupabaseClient } from './supabase';
import {
  buildVaultStoragePath,
  isValidOwnedStoragePath,
  SIGNED_URL_TTL_SECONDS,
  VAULT_STORAGE_BUCKET,
  validateVaultUploadFile,
} from './vaultSecurity';

export class ApiError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(cb: (() => void) | null) {
  unauthorizedHandler = cb;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject<T extends Record<string, unknown>>(val: unknown): T {
  if (val && typeof val === 'object' && !Array.isArray(val)) return val as T;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as T;
    } catch {
      return {} as T;
    }
  }
  return {} as T;
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  return e.code === 'PGRST205' || /could not find the table/i.test(e.message || '');
}

function sanitizeMetadataText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function toApiError(error: unknown, fallback = 'Database request failed.'): ApiError {
  if (error instanceof ApiError) return error;
  const errObj =
    error && typeof error === 'object'
      ? (error as { code?: string; status?: number; message?: string; hint?: string })
      : null;
  const code = errObj?.code;
  const status = errObj?.status;
  const msg = errObj?.message || (error instanceof Error ? error.message : '');

  if (
    status === 401 ||
    code === 'PGRST301' ||
    /jwt expired|invalid jwt|session.*not.*found|auth session missing/i.test(msg)
  ) {
    unauthorizedHandler?.();
    return new ApiError('Your session has expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }
  if (code === '42501' || /permission denied|row-level security/i.test(msg)) {
    return new ApiError(
      'Database permission denied (RLS). Execute supabase/schema.sql and supabase/document_vault_security.sql in Supabase SQL Editor.',
      403,
      code
    );
  }
  if (code === 'PGRST205' || /could not find the table/i.test(msg)) {
    return new ApiError(
      'Required Supabase tables are not initialized. Execute supabase/schema.sql in Supabase SQL Editor.',
      404,
      code
    );
  }
  if (code === '22P02' || /invalid input syntax for type uuid/i.test(msg)) {
    return new ApiError(
      'Invalid identifier format (UUID expected). Refresh the page and select a valid record.',
      400,
      code
    );
  }
  if (code === '23505') {
    return new ApiError('This record already exists.', 409, code);
  }
  if (code === '23503') {
    return new ApiError('Referenced record does not exist in Supabase.', 400, code);
  }
  if (code === '23514' || code === '22001' || code === 'P0001') {
    return new ApiError(fallback, 400, code);
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return new ApiError(
      'Unable to reach Supabase right now. Check your internet connection and Supabase configuration.',
      0,
      'NETWORK_ERROR'
    );
  }
  return new ApiError(fallback, status || 500, code);
}

function normalizeScholarshipRow(row: Record<string, unknown>): RawScholarshipRecord {
  const criteriaRaw = row.criteria ?? row.criteria_json;
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    provider: String(row.provider ?? ''),
    scheme_category: String(row.scheme_category ?? ''),
    state_scope: String(row.state_scope ?? 'All India'),
    portal_name: String(row.portal_name ?? ''),
    official_url: String(row.official_url ?? ''),
    submission_mode: String(row.submission_mode ?? ''),
    degree_levels: parseJsonArray<string>(row.degree_levels),
    courses: parseJsonArray<string>(row.courses),
    fields: parseJsonArray<string>(row.fields),
    award_amount: Number(row.award_amount ?? 0),
    award_display: String(row.award_display ?? ''),
    deadline: String(row.deadline ?? ''),
    verified_source: Boolean(row.verified_source),
    source_domain: String(row.source_domain ?? ''),
    renewal_rule: String(row.renewal_rule ?? ''),
    description: String(row.description ?? ''),
    criteria: parseJsonArray<ScholarshipCriterionRule>(criteriaRaw),
    required_docs: parseJsonArray<string>(row.required_docs),
    featured: Boolean(row.featured),
  };
}

function normalizeProfileRow(
  row: Record<string, unknown>,
  fallbackUser: { id: string; email?: string; full_name?: string }
): StudentProfile {
  return {
    user_id: String(row.id ?? row.user_id ?? fallbackUser.id),
    onboarding_completed: Boolean(row.onboarding_completed),
    full_name: String(row.full_name || fallbackUser.full_name || fallbackUser.email?.split('@')[0] || 'Student'),
    email: String(row.email || fallbackUser.email || ''),
    nationality: String(row.nationality || 'Indian'),
    state: String(row.state ?? ''),
    district: String(row.district ?? ''),
    college: String(row.college ?? ''),
    institution_type: String(row.institution_type ?? ''),
    institution_recognition: String(row.institution_recognition ?? ''),
    degree_level: String(row.degree_level ?? ''),
    course: String(row.course ?? ''),
    branch: String(row.branch ?? ''),
    academic_year:
      row.academic_year === null || row.academic_year === undefined || row.academic_year === ''
        ? null
        : Number(row.academic_year),
    semester: String(row.semester ?? ''),
    marks_10th:
      row.marks_10th === null || row.marks_10th === undefined || row.marks_10th === ''
        ? null
        : Number(row.marks_10th),
    marks_12th:
      row.marks_12th === null || row.marks_12th === undefined || row.marks_12th === ''
        ? null
        : Number(row.marks_12th),
    cgpa:
      row.cgpa === null || row.cgpa === undefined || row.cgpa === '' ? null : Number(row.cgpa),
    family_income_inr:
      row.family_income_inr === null ||
      row.family_income_inr === undefined ||
      row.family_income_inr === ''
        ? null
        : Number(row.family_income_inr),
    community_category: String(row.community_category ?? ''),
    gender: String(row.gender ?? ''),
    disability_status: String(row.disability_status ?? ''),
    first_graduate: String(row.first_graduate ?? ''),
    special_category: String(row.special_category ?? ''),
    certificates_available: parseJsonArray<string>(row.certificates_available),
    achievements: String(row.achievements ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

function normalizeDocumentRow(row: Record<string, unknown>): VaultDocument {
  const rawState = String(row.verification_state ?? 'Pending Review');
  const verification_state: VaultDocument['verification_state'] =
    rawState === 'Verified' || rawState === 'Needs Update' ? rawState : 'Pending Review';
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    category: String(row.category ?? ''),
    file_name: String(row.file_name ?? 'document.pdf'),
    file_size: Number(row.file_size ?? 0),
    mime_type: String(row.mime_type ?? 'application/pdf'),
    storage_path: String(row.storage_path ?? ''),
    content_preview: String(row.content_preview ?? ''),
    verification_state,
    expiry_date: String(row.expiry_date ?? ''),
    uploaded_at: String(row.uploaded_at ?? ''),
    notes: String(row.notes ?? ''),
  };
}

function normalizeAutopilotConfig(row: Record<string, unknown>, userId: string): AutopilotConfig {
  return {
    user_id: String(row.user_id ?? userId),
    active: row.active === undefined ? true : Boolean(row.active),
    min_award: Number(row.min_award ?? 10000),
    target_degrees: parseJsonArray<string>(row.target_degrees),
    preferred_sources: parseJsonArray<string>(row.preferred_sources),
    auto_discovery: row.auto_discovery === undefined ? true : Boolean(row.auto_discovery),
    auto_eligibility: row.auto_eligibility === undefined ? true : Boolean(row.auto_eligibility),
    auto_doc_check: row.auto_doc_check === undefined ? true : Boolean(row.auto_doc_check),
    auto_prepare_checklist:
      row.auto_prepare_checklist === undefined ? true : Boolean(row.auto_prepare_checklist),
    deadline_alert_days: Number(row.deadline_alert_days ?? 30),
    scan_cadence: String(row.scan_cadence || 'Every 6 hours'),
    last_scan_at: String(row.last_scan_at ?? ''),
    next_scan_at: String(row.next_scan_at ?? ''),
  };
}

function normalizeTaskRow(row: Record<string, unknown>): AgentTask {
  const rawStatus = String(row.status ?? 'awaiting_approval');
  const status: AgentTask['status'] =
    rawStatus === 'completed' || rawStatus === 'dismissed' ? rawStatus : 'awaiting_approval';
  const payloadObj = parseJsonObject<Record<string, unknown>>(row.payload ?? row.payload_json);
  const stringPayload: Record<string, string> = {};
  for (const [k, v] of Object.entries(payloadObj)) {
    stringPayload[k] = String(v ?? '');
  }
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    task_type: String(row.task_type ?? 'application'),
    scholarship_id: String(row.scholarship_id ?? ''),
    status,
    payload: stringPayload,
    created_at: String(row.created_at ?? ''),
    resolved_at: String(row.resolved_at ?? ''),
  };
}

function normalizeLogRow(row: Record<string, unknown>): AgentLog {
  const rawStatus = String(row.execution_status ?? 'Completed');
  const execution_status: AgentLog['execution_status'] =
    rawStatus === 'Needs Action' || rawStatus === 'Flagged' || rawStatus === 'In Progress'
      ? rawStatus
      : 'Completed';
  return {
    id: String(row.id),
    action_type: String(row.action_type ?? 'Autopilot Scan'),
    action_title: String(row.action_title ?? ''),
    scholarship_name: String(row.scholarship_name ?? ''),
    scholarship_id: String(row.scholarship_id ?? ''),
    detail: String(row.detail ?? ''),
    execution_status,
    created_at: String(row.created_at ?? ''),
  };
}

async function requireSessionUser(options?: { verifyServer?: boolean }): Promise<SupabaseUser> {
  const client = getSupabaseClient();
  const { data, error } = await client.auth.getSession();
  const session = data.session;
  if (error || !session?.user) {
    unauthorizedHandler?.();
    throw new ApiError('Authentication required. Please sign in to continue.', 401, 'UNAUTHORIZED');
  }

  if (typeof session.expires_at === 'number' && session.expires_at * 1000 <= Date.now()) {
    unauthorizedHandler?.();
    throw new ApiError('Your session has expired. Please sign in again.', 401, 'SESSION_EXPIRED');
  }

  if (options?.verifyServer && typeof client.auth.getUser === 'function') {
    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData?.user || userData.user.id !== session.user.id) {
      unauthorizedHandler?.();
      throw new ApiError(
        'Your session is no longer valid. Please sign in again.',
        401,
        'UNAUTHORIZED'
      );
    }
    return userData.user;
  }

  return session.user;
}

export async function ensureUserProfile(authUser: SupabaseUser): Promise<StudentProfile> {
  const client = getSupabaseClient();
  const rawFull =
    typeof authUser.user_metadata?.full_name === 'string'
      ? authUser.user_metadata.full_name.trim()
      : '';
  const rawName =
    typeof authUser.user_metadata?.name === 'string'
      ? authUser.user_metadata.name.trim()
      : '';
  const metadataName = rawFull || rawName;
  const fallbackName = metadataName || authUser.email?.split('@')[0] || 'Student';

  const { data: existing, error: selectErr } = await client
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (selectErr) throw toApiError(selectErr, 'Unable to load student profile.');

  if (existing) {
    return normalizeProfileRow(existing as Record<string, unknown>, {
      id: authUser.id,
      email: authUser.email,
      full_name: fallbackName,
    });
  }

  const now = new Date().toISOString();
  const seedPayload = {
    id: authUser.id,
    full_name: fallbackName,
    email: authUser.email ?? '',
    nationality: 'Indian',
    onboarding_completed: false,
    certificates_available: [],
    updated_at: now,
  };

  const { data: created, error: insertErr } = await client
    .from('profiles')
    .insert(seedPayload)
    .select('*')
    .single();

  if (insertErr) {
    if ((insertErr as { code?: string }).code === '23505') {
      const { data: raced } = await client
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();
      if (raced) {
        return normalizeProfileRow(raced as Record<string, unknown>, {
          id: authUser.id,
          email: authUser.email,
          full_name: fallbackName,
        });
      }
    }
    throw toApiError(insertErr, 'Unable to create student profile.');
  }

  return normalizeProfileRow(created as Record<string, unknown>, {
    id: authUser.id,
    email: authUser.email,
    full_name: fallbackName,
  });
}

async function fetchDocumentsOptional(userId: string): Promise<VaultDocument[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('documents')
    .select('*')
    .eq('user_id', userId)
    .order('uploaded_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) return [];
    throw toApiError(error, 'Unable to load Document Vault.');
  }
  return (data ?? []).map((row) => normalizeDocumentRow(row as Record<string, unknown>));
}

async function insertAgentLogSafe(
  userId: string,
  entry: {
    action_type: string;
    action_title: string;
    detail: string;
    execution_status?: AgentLog['execution_status'];
    scholarship_name?: string;
    scholarship_id?: string;
  }
): Promise<AgentLog | null> {
  const client = getSupabaseClient();
  const rowPayload = {
    id: generateUuid(),
    user_id: userId,
    action_type: entry.action_type,
    action_title: entry.action_title,
    scholarship_name: entry.scholarship_name ?? '',
    scholarship_id: entry.scholarship_id ?? '',
    detail: entry.detail,
    execution_status: entry.execution_status ?? 'Completed',
    created_at: new Date().toISOString(),
  };

  const { data, error } = await client.from('agent_logs').insert(rowPayload).select('*').single();
  if (error) {
    if (isMissingTableError(error)) return null;
    return null;
  }
  return normalizeLogRow(data as Record<string, unknown>);
}

async function ensureAutopilotConfig(userId: string): Promise<AutopilotConfig> {
  const client = getSupabaseClient();
  const { data: existing, error: selErr } = await client
    .from('autopilot_config')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (selErr) throw toApiError(selErr, 'Unable to load Autopilot settings.');
  if (existing) return normalizeAutopilotConfig(existing as Record<string, unknown>, userId);

  const defaultRow = {
    user_id: userId,
    active: true,
    min_award: 10000,
    target_degrees: ['UG', 'PG', 'Diploma'],
    preferred_sources: [
      'Government of India',
      'State Government',
      'Private & CSR',
      'NGO & Trust',
    ],
    auto_discovery: true,
    auto_eligibility: true,
    auto_doc_check: true,
    auto_prepare_checklist: true,
    deadline_alert_days: 30,
    scan_cadence: 'Every 6 hours',
    last_scan_at: '',
    next_scan_at: '',
  };

  const { data: created, error: insErr } = await client
    .from('autopilot_config')
    .upsert(defaultRow, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (insErr) throw toApiError(insErr, 'Unable to initialize Autopilot configuration.');
  return normalizeAutopilotConfig(created as Record<string, unknown>, userId);
}

function buildFillableSummary(profile: StudentProfile): Record<string, string> {
  const incomeDisp =
    profile.family_income_inr !== null && profile.family_income_inr !== undefined
      ? formatInrAmount(profile.family_income_inr)
      : 'Not set';
  const marks10 = profile.marks_10th !== null ? `${profile.marks_10th}%` : 'Not set';
  const marks12 = profile.marks_12th !== null ? `${profile.marks_12th}%` : 'Not set';
  const cgpaDisp = profile.cgpa !== null ? `${profile.cgpa}` : 'Not set';

  return {
    'Applicant Name': profile.full_name || 'Not set',
    'Nationality / State': `${profile.nationality || 'Indian'} · ${profile.state || 'State unset'} (${profile.district || 'District unset'})`,
    Institution: profile.college || 'Not set',
    'Course & Year': `${profile.degree_level || 'Degree unset'} — ${profile.course || 'Course unset'} (${profile.branch || 'Branch unset'}), Year ${profile.academic_year ?? '—'} (${profile.semester || '—'})`,
    'Academic Marks': `10th: ${marks10} · 12th: ${marks12} · CGPA: ${cgpaDisp}`,
    'Annual Family Income': incomeDisp,
    'Category / First Graduate': `${profile.community_category || 'Not specified'} · First Graduate: ${profile.first_graduate || 'Not specified'}`,
  };
}

function buildInitialChecklist(sch: RawScholarshipRecord, docs: VaultDocument[]): ChecklistItem[] {
  const verifiedCats = new Set(
    docs.filter((d) => d.verification_state === 'Verified').map((d) => d.category)
  );
  const checklist: ChecklistItem[] = [
    {
      id: 'chk-elig',
      label: 'Confirm scheme eligibility rules',
      category: 'Eligibility',
      completed: true,
    },
  ];
  sch.required_docs.forEach((cat, index) => {
    checklist.push({
      id: `chk-doc-${index + 1}`,
      label: `Prepare ${cat}`,
      category: cat,
      completed: verifiedCats.has(cat),
    });
  });
  checklist.push({
    id: 'chk-submit',
    label: `Submit manually on ${sch.portal_name} & save Application ID`,
    category: 'Manual Submission',
    completed: false,
  });
  return checklist;
}

export const api = {
  getPublicOverview: async (): Promise<PublicOverview> => {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('scholarships')
      .select(
        'id,name,provider,scheme_category,state_scope,portal_name,award_display,award_amount,deadline,description,verified_source,featured'
      );

    if (error) throw toApiError(error, 'Unable to load Indian scholarship registry.');

    const rows = data ?? [];
    const totalSchemes = rows.length;
    const verifiedSchemes = rows.filter((r) => Boolean(r.verified_source)).length;
    const featuredRows = rows
      .filter((r) => Boolean(r.featured))
      .sort((a, b) => Number(b.award_amount ?? 0) - Number(a.award_amount ?? 0))
      .slice(0, 3);
    const chosen =
      featuredRows.length > 0
        ? featuredRows
        : [...rows]
            .sort((a, b) => Number(b.award_amount ?? 0) - Number(a.award_amount ?? 0))
            .slice(0, 3);

    return {
      total_schemes: totalSchemes,
      verified_schemes: verifiedSchemes,
      featured: chosen.map((s) => ({
        id: String(s.id),
        name: String(s.name ?? ''),
        provider: String(s.provider ?? ''),
        scheme_category: String(s.scheme_category ?? ''),
        state_scope: String(s.state_scope ?? 'All India'),
        portal_name: String(s.portal_name ?? ''),
        award_display: String(s.award_display ?? ''),
        deadline: String(s.deadline ?? ''),
        description: String(s.description ?? ''),
      })),
    };
  },

  getProfile: async (): Promise<StudentProfile> => {
    const authUser = await requireSessionUser();
    return ensureUserProfile(authUser);
  },

  updateProfile: async (data: Partial<StudentProfile>): Promise<StudentProfile> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    const current = await ensureUserProfile(authUser);

    const optNumber = (val: unknown, fallback: number | null): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const num = Number(val);
      return Number.isFinite(num) ? num : fallback;
    };

    const optInt = (val: unknown, fallback: number | null): number | null => {
      const n = optNumber(val, fallback);
      return n === null ? null : Math.round(n);
    };

    const strVal = (val: unknown, fallback: string) =>
      val === undefined ? fallback : String(val ?? '').trim();

    const merged: Omit<StudentProfile, 'user_id' | 'onboarding_completed' | 'email' | 'updated_at'> = {
      full_name: strVal(data.full_name, current.full_name) || current.full_name,
      nationality: strVal(data.nationality, current.nationality) || 'Indian',
      state: strVal(data.state, current.state),
      district: strVal(data.district, current.district),
      college: strVal(data.college, current.college),
      institution_type: strVal(data.institution_type, current.institution_type),
      institution_recognition: strVal(data.institution_recognition, current.institution_recognition),
      degree_level: strVal(data.degree_level, current.degree_level),
      course: strVal(data.course, current.course),
      branch: strVal(data.branch, current.branch),
      academic_year: optInt(
        data.academic_year === undefined ? current.academic_year : data.academic_year,
        current.academic_year
      ),
      semester: strVal(data.semester, current.semester),
      marks_10th: optNumber(
        data.marks_10th === undefined ? current.marks_10th : data.marks_10th,
        current.marks_10th
      ),
      marks_12th: optNumber(
        data.marks_12th === undefined ? current.marks_12th : data.marks_12th,
        current.marks_12th
      ),
      cgpa: optNumber(data.cgpa === undefined ? current.cgpa : data.cgpa, current.cgpa),
      family_income_inr: optInt(
        data.family_income_inr === undefined ? current.family_income_inr : data.family_income_inr,
        current.family_income_inr
      ),
      community_category: strVal(data.community_category, current.community_category),
      gender: strVal(data.gender, current.gender),
      disability_status: strVal(data.disability_status, current.disability_status),
      first_graduate: strVal(data.first_graduate, current.first_graduate),
      special_category: strVal(data.special_category, current.special_category),
      certificates_available:
        data.certificates_available === undefined
          ? current.certificates_available
          : data.certificates_available,
      achievements: strVal(data.achievements, current.achievements),
    };

    const onboarding_completed = computeOnboardingCompleted(merged);
    const now = new Date().toISOString();

    const { data: updatedRow, error: updateErr } = await client
      .from('profiles')
      .update({
        ...merged,
        onboarding_completed,
        updated_at: now,
      })
      .eq('id', authUser.id)
      .select('*')
      .single();

    if (updateErr) throw toApiError(updateErr, 'Unable to update student profile.');

    // Sync metadata with Supabase Auth user silently (non-fatal if offline/rate-limited)
    client.auth
      .updateUser({
        data: {
          full_name: merged.full_name,
          onboarding_completed,
        },
      })
      .catch(() => {});

    const incomeDesc =
      merged.family_income_inr !== null ? formatInrAmount(merged.family_income_inr) : 'income unset';
    await insertAgentLogSafe(authUser.id, {
      action_type: 'Eligibility Checked',
      action_title: 'Recalculated Indian eligibility matrix after student profile update',
      detail: `Updated profile (${merged.state || 'State unset'}, ${merged.course || 'Course unset'}, ${incomeDesc}); scheme verdicts refreshed.`,
      execution_status: 'Completed',
      scholarship_name: 'Indian Eligibility Matrix',
    });

    return normalizeProfileRow(updatedRow as Record<string, unknown>, {
      id: authUser.id,
      email: authUser.email,
      full_name: merged.full_name,
    });
  },

  getScholarships: async (
    params?: Record<string, string | boolean | number>
  ): Promise<{ items: Scholarship[]; total: number }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    const [profile, schRes, savedRes, appsRes, docs] = await Promise.all([
      ensureUserProfile(authUser),
      client.from('scholarships').select('*'),
      client.from('saved_scholarships').select('scholarship_id').eq('user_id', authUser.id),
      client.from('applications').select('scholarship_id,status').eq('user_id', authUser.id),
      fetchDocumentsOptional(authUser.id),
    ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scholarships.');
    if (savedRes.error) throw toApiError(savedRes.error, 'Unable to load saved scholarships.');
    if (appsRes.error) throw toApiError(appsRes.error, 'Unable to load applications.');

    const savedIds = new Set(
      (savedRes.data ?? []).map((r) => String((r as { scholarship_id: string }).scholarship_id))
    );
    const appMap = new Map<string, string>(
      (appsRes.data ?? []).map((r) => {
        const row = r as { scholarship_id: string; status: string };
        return [String(row.scholarship_id), String(row.status)];
      })
    );

    const q = String(params?.q ?? '').trim().toLowerCase();
    const degree = String(params?.degree ?? '').trim();
    const eligibilityFilter = String(params?.eligibility ?? '').trim();
    const schemeCategory = String(params?.scheme_category ?? '').trim();
    const stateScope = String(params?.state_scope ?? '').trim();
    const verifiedOnly = Boolean(params?.verified);
    const savedOnly = Boolean(params?.saved);
    const minAward = Number(params?.min_award ?? 0) || 0;
    const sortBy = String(params?.sort ?? 'match');

    const items: Scholarship[] = [];

    for (const rawRow of schRes.data ?? []) {
      const sch = normalizeScholarshipRow(rawRow as Record<string, unknown>);
      const enriched = enrichScholarship(
        sch,
        profile,
        docs,
        savedIds.has(sch.id),
        appMap.get(sch.id) ?? null
      );

      if (q) {
        const hay = `${sch.name} ${sch.provider} ${sch.scheme_category} ${sch.state_scope} ${sch.portal_name} ${sch.fields.join(' ')} ${sch.courses.join(' ')} ${sch.description}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (degree && degree !== 'All' && !sch.degree_levels.includes(degree)) continue;
      if (eligibilityFilter && eligibilityFilter !== 'All' && enriched.eligibility_status !== eligibilityFilter) {
        continue;
      }
      if (schemeCategory && schemeCategory !== 'All' && sch.scheme_category !== schemeCategory) {
        continue;
      }
      if (stateScope && stateScope !== 'All' && sch.state_scope !== stateScope) continue;
      if (verifiedOnly && !sch.verified_source) continue;
      if (savedOnly && !enriched.saved) continue;
      if (sch.award_amount < minAward) continue;

      items.push(enriched);
    }

    const statusRank: Record<string, number> = {
      Eligible: 5,
      'Potentially eligible': 4,
      'More information required': 3,
      'Not eligible': 2,
      'Not verified': 1,
      Expired: 0,
    };

    if (sortBy === 'award') {
      items.sort((a, b) => b.award_amount - a.award_amount);
    } else if (sortBy === 'deadline') {
      items.sort((a, b) => {
        const aClosed = a.days_until_deadline < 0 ? 1 : 0;
        const bClosed = b.days_until_deadline < 0 ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        return a.days_until_deadline - b.days_until_deadline;
      });
    } else {
      items.sort((a, b) => {
        const rankDiff =
          (statusRank[b.eligibility_status] ?? 0) - (statusRank[a.eligibility_status] ?? 0);
        if (rankDiff !== 0) return rankDiff;
        if (b.match_percentage !== a.match_percentage) return b.match_percentage - a.match_percentage;
        return b.award_amount - a.award_amount;
      });
    }

    return { items, total: items.length };
  },

  toggleSaveScholarship: async (id: string): Promise<{ id: string; saved: boolean }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Scholarship not found.', 404);

    const [schRes, existingRes] = await Promise.all([
      client.from('scholarships').select('id,name').eq('id', id).maybeSingle(),
      client
        .from('saved_scholarships')
        .select('id')
        .eq('user_id', authUser.id)
        .eq('scholarship_id', id)
        .maybeSingle(),
    ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to verify scholarship.');
    if (!schRes.data) throw new ApiError('Scholarship not found.', 404);
    if (existingRes.error) throw toApiError(existingRes.error, 'Unable to read shortlist.');

    let newSaved = false;
    if (existingRes.data) {
      const { error: delErr } = await client
        .from('saved_scholarships')
        .delete()
        .eq('user_id', authUser.id)
        .eq('scholarship_id', id);
      if (delErr) throw toApiError(delErr, 'Unable to remove saved scholarship.');
      newSaved = false;
    } else {
      const { error: insErr } = await client
        .from('saved_scholarships')
        .insert({ id: generateUuid(), user_id: authUser.id, scholarship_id: id });
      if (insErr) throw toApiError(insErr, 'Unable to save scholarship.');
      newSaved = true;
    }

    const schName = String((schRes.data as { name?: string }).name || id);
    await insertAgentLogSafe(authUser.id, {
      action_type: 'Scholarship Investigated',
      action_title: `${newSaved ? 'Saved to' : 'Removed from'} scholarship shortlist`,
      detail: `${schName} shortlist status updated.`,
      execution_status: 'Completed',
      scholarship_name: schName,
      scholarship_id: id,
    });

    return { id, saved: newSaved };
  },

  getEligibility: async (id: string): Promise<EligibilityDetailResponse> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Scholarship not found.', 404);

    const [schRes, profile, savedRes, appRes, docs] = await Promise.all([
      client.from('scholarships').select('*').eq('id', id).maybeSingle(),
      ensureUserProfile(authUser),
      client
        .from('saved_scholarships')
        .select('scholarship_id')
        .eq('user_id', authUser.id)
        .eq('scholarship_id', id)
        .maybeSingle(),
      client
        .from('applications')
        .select('id,status,progress')
        .eq('user_id', authUser.id)
        .eq('scholarship_id', id)
        .maybeSingle(),
      fetchDocumentsOptional(authUser.id),
    ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scholarship details.');
    if (!schRes.data) throw new ApiError('Scholarship not found.', 404);
    if (savedRes.error) throw toApiError(savedRes.error, 'Unable to check saved status.');
    if (appRes.error) throw toApiError(appRes.error, 'Unable to check application status.');

    const rawSch = normalizeScholarshipRow(schRes.data as Record<string, unknown>);
    const evaluation = evaluateScholarship(rawSch, profile, docs);

    return {
      scholarship: {
        id: rawSch.id,
        name: rawSch.name,
        provider: rawSch.provider,
        scheme_category: rawSch.scheme_category,
        state_scope: rawSch.state_scope,
        portal_name: rawSch.portal_name,
        official_url: rawSch.official_url,
        submission_mode: rawSch.submission_mode,
        degree_levels: rawSch.degree_levels,
        courses: rawSch.courses,
        fields: rawSch.fields,
        award_amount: rawSch.award_amount,
        award_display: rawSch.award_display,
        deadline: rawSch.deadline,
        verified_source: rawSch.verified_source,
        source_domain: rawSch.source_domain,
        renewal_rule: rawSch.renewal_rule,
        description: rawSch.description,
        required_docs: rawSch.required_docs,
        saved: Boolean(savedRes.data),
        featured: rawSch.featured,
      },
      evaluation,
      profile,
      application: appRes.data
        ? {
            id: String((appRes.data as { id: string }).id),
            status: String((appRes.data as { status: string }).status),
            progress: Number((appRes.data as { progress: number }).progress ?? 0),
          }
        : null,
    };
  },

  getDashboard: async (): Promise<DashboardData> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    const [profile, schRes, savedRes, appsRes, docs, autopilotRes, tasksRes, logsRes] =
      await Promise.all([
        ensureUserProfile(authUser),
        client.from('scholarships').select('*'),
        client.from('saved_scholarships').select('scholarship_id').eq('user_id', authUser.id),
        client
          .from('applications')
          .select('id,scholarship_id,status,progress,next_action')
          .eq('user_id', authUser.id),
        fetchDocumentsOptional(authUser.id),
        client.from('autopilot_config').select('*').eq('user_id', authUser.id).maybeSingle(),
        client
          .from('agent_tasks')
          .select('id')
          .eq('user_id', authUser.id)
          .eq('status', 'awaiting_approval'),
        client
          .from('agent_logs')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scholarships.');
    if (savedRes.error) throw toApiError(savedRes.error, 'Unable to load shortlist.');
    if (appsRes.error) throw toApiError(appsRes.error, 'Unable to load applications.');
    if (autopilotRes.error && !isMissingTableError(autopilotRes.error)) {
      throw toApiError(autopilotRes.error, 'Unable to load Autopilot settings.');
    }
    if (tasksRes.error && !isMissingTableError(tasksRes.error)) {
      throw toApiError(tasksRes.error, 'Unable to load Autopilot tasks.');
    }
    if (logsRes.error && !isMissingTableError(logsRes.error)) {
      throw toApiError(logsRes.error, 'Unable to load Activity logs.');
    }

    const savedIds = new Set(
      (savedRes.data ?? []).map((r) => String((r as { scholarship_id: string }).scholarship_id))
    );
    const appRows = appsRes.data ?? [];
    const appMap = new Map<string, string>(
      appRows.map((r) => {
        const row = r as { scholarship_id: string; status: string };
        return [String(row.scholarship_id), String(row.status)];
      })
    );

    const evaluated: Scholarship[] = [];
    let eligibleCount = 0;
    let potentiallyCount = 0;
    let moreInfoCount = 0;
    let ineligibleCount = 0;
    let potentialFunding = 0;

    const schById = new Map<string, RawScholarshipRecord>();
    for (const row of schRes.data ?? []) {
      const sch = normalizeScholarshipRow(row as Record<string, unknown>);
      schById.set(sch.id, sch);
      const enriched = enrichScholarship(
        sch,
        profile,
        docs,
        savedIds.has(sch.id),
        appMap.get(sch.id) ?? null
      );
      evaluated.push(enriched);

      if (enriched.eligibility_status === 'Eligible') {
        eligibleCount += 1;
        potentialFunding += sch.award_amount;
      } else if (enriched.eligibility_status === 'Potentially eligible') {
        potentiallyCount += 1;
        potentialFunding += sch.award_amount;
      } else if (enriched.eligibility_status === 'More information required') {
        moreInfoCount += 1;
      } else {
        ineligibleCount += 1;
      }
    }

    evaluated.sort((a, b) => {
      const aElig = a.eligibility_status === 'Eligible' ? 2 : a.eligibility_status === 'Potentially eligible' ? 1 : 0;
      const bElig = b.eligibility_status === 'Eligible' ? 2 : b.eligibility_status === 'Potentially eligible' ? 1 : 0;
      if (bElig !== aElig) return bElig - aElig;
      if (b.match_percentage !== a.match_percentage) return b.match_percentage - a.match_percentage;
      return b.award_amount - a.award_amount;
    });

    const recommended = evaluated
      .filter((x) => x.eligibility_status === 'Eligible' || x.eligibility_status === 'Potentially eligible')
      .slice(0, 4);

    const upcomingDeadlines = evaluated
      .filter(
        (x) =>
          x.days_until_deadline >= 0 &&
          (x.eligibility_status === 'Eligible' || x.eligibility_status === 'Potentially eligible')
      )
      .sort((a, b) => a.days_until_deadline - b.days_until_deadline)
      .slice(0, 5);

    const verifiedDocs = docs.filter((d) => d.verification_state === 'Verified').length;
    const pendingDocs = docs.filter((d) => d.verification_state !== 'Verified').length;
    const pendingTasksCount = (tasksRes.data ?? []).length;

    const alerts: DashboardData['alerts'] = [];
    if (!profile.onboarding_completed) {
      alerts.push({
        id: 'alert-onboarding',
        title: 'Complete your Indian academic profile',
        detail:
          'Add your state, degree, 12th marks, and annual family income in ₹ to unlock accurate eligibility checks.',
        link: '/profile',
      });
    }
    if (pendingDocs > 0) {
      alerts.push({
        id: 'alert-docs',
        title: `${pendingDocs} Indian credential awaits review`,
        detail: 'Confirm certificate verification status before portal filing.',
        link: '/vault',
      });
    }
    if (pendingTasksCount > 0) {
      alerts.push({
        id: 'alert-autopilot',
        title: `${pendingTasksCount} Autopilot task(s) awaiting approval`,
        detail: 'Review prepared Indian portal checklists and shortlisted schemes.',
        link: '/autopilot',
      });
    }
    const urgent = upcomingDeadlines.filter((x) => x.days_until_deadline <= 20);
    if (urgent.length > 0) {
      alerts.push({
        id: 'alert-deadline',
        title: `${urgent.length} eligible Indian scheme closes within 20 days`,
        detail: `Nearest: ${urgent[0].name} (${urgent[0].days_until_deadline} days left on ${urgent[0].portal_name}).`,
        link: '/applications',
      });
    }

    const appsFormatted = appRows
      .map((r) => {
        const row = r as Record<string, unknown>;
        const schId = String(row.scholarship_id ?? '');
        const schMeta = schById.get(schId);
        return {
          id: String(row.id),
          scholarship_id: schId,
          scholarship_name: schMeta?.name ?? 'Indian Scholarship',
          provider: schMeta?.provider ?? '',
          portal_name: schMeta?.portal_name ?? '',
          award_display: schMeta?.award_display ?? '',
          deadline: schMeta?.deadline ?? '',
          status: String(row.status ?? 'Drafting'),
          progress: Number(row.progress ?? 0),
          next_action: String(row.next_action ?? ''),
        };
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline));

    const autopilotRow = autopilotRes.data as Record<string, unknown> | null;

    return {
      profile,
      stats: {
        discovered: evaluated.length,
        eligible: eligibleCount,
        potentially_eligible: potentiallyCount,
        more_info: moreInfoCount,
        ineligible: ineligibleCount,
        applications_in_progress: appRows.length,
        total_potential_funding: potentialFunding,
      },
      document_readiness: {
        total: docs.length,
        verified: verifiedDocs,
        pending: pendingDocs,
        readiness_percentage: docs.length > 0 ? Math.round((verifiedDocs / docs.length) * 100) : 0,
      },
      recommended,
      upcoming_deadlines: upcomingDeadlines,
      applications: appsFormatted,
      autopilot: {
        active: autopilotRow ? Boolean(autopilotRow.active) : true,
        last_scan_at: autopilotRow ? String(autopilotRow.last_scan_at ?? '') : '',
        next_scan_at: autopilotRow ? String(autopilotRow.next_scan_at ?? '') : '',
        pending_tasks: pendingTasksCount,
      },
      recent_activity: (logsRes.data ?? []).map((l) => normalizeLogRow(l as Record<string, unknown>)),
      alerts,
    };
  },

  getVault: async (): Promise<{ documents: VaultDocument[]; missing: MissingDocumentRef[] }> => {
    const authUser = await requireSessionUser({ verifyServer: true });
    const client = getSupabaseClient();

    const [docsRes, savedRes, appsRes, schRes] = await Promise.all([
      client
        .from('documents')
        .select('*')
        .eq('user_id', authUser.id)
        .order('uploaded_at', { ascending: false }),
      client.from('saved_scholarships').select('scholarship_id').eq('user_id', authUser.id),
      client.from('applications').select('scholarship_id').eq('user_id', authUser.id),
      client.from('scholarships').select('id,name,required_docs'),
    ]);

    if (docsRes.error) throw toApiError(docsRes.error, 'Unable to load Document Vault.');
    if (savedRes.error) throw toApiError(savedRes.error, 'Unable to check saved scheme requirements.');
    if (appsRes.error) throw toApiError(appsRes.error, 'Unable to check tracked application requirements.');
    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scheme certificate requirements.');

    const docs = (docsRes.data ?? []).map((r) => normalizeDocumentRow(r as Record<string, unknown>));
    const presentCategories = new Set(docs.map((d) => d.category));
    const schById = new Map<string, { id: string; name: string; required_docs: string[] }>();
    for (const row of schRes.data ?? []) {
      const r = row as Record<string, unknown>;
      schById.set(String(r.id), {
        id: String(r.id),
        name: String(r.name ?? ''),
        required_docs: parseJsonArray<string>(r.required_docs),
      });
    }

    const trackedIds = new Set<string>([
      ...(savedRes.data ?? []).map((r) => String((r as { scholarship_id: string }).scholarship_id)),
      ...(appsRes.data ?? []).map((r) => String((r as { scholarship_id: string }).scholarship_id)),
    ]);

    const missing: MissingDocumentRef[] = [];
    const seenPairs = new Set<string>();

    for (const schId of trackedIds) {
      const sch = schById.get(schId);
      if (!sch) continue;
      for (const cat of sch.required_docs) {
        const key = `${cat}::${sch.id}`;
        if (!presentCategories.has(cat) && !seenPairs.has(key)) {
          seenPairs.add(key);
          missing.push({ category: cat, scholarship_id: sch.id, scholarship_name: sch.name });
        }
      }
    }

    return { documents: docs, missing };
  },

  uploadVaultDoc: async (formData: FormData): Promise<VaultDocument> => {
    const authUser = await requireSessionUser({ verifyServer: true });
    const client = getSupabaseClient();

    let title = sanitizeMetadataText(formData.get('title'), 140);
    const category =
      sanitizeMetadataText(formData.get('category'), 80) || 'Bonafide Certificate';
    const rawExpiry = sanitizeMetadataText(formData.get('expiry_date'), 32);
    const expiry_date = /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry) ? rawExpiry : '';
    const notes = sanitizeMetadataText(formData.get('notes'), 300);
    const fileEntry = formData.get('file');
    const file = fileEntry instanceof File ? fileEntry : null;

    const validation = await validateVaultUploadFile(file);
    if (!validation.ok) {
      throw new ApiError(validation.error, 400, 'INVALID_UPLOAD');
    }

    if (!title) {
      title =
        validation.displayFileName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim() || 'Indian Certificate';
    }

    // Prevent exact duplicate upload under the same category
    const { data: dupRows, error: dupErr } = await client
      .from('documents')
      .select('id,file_name,file_size')
      .eq('user_id', authUser.id)
      .eq('category', category);

    if (dupErr) throw toApiError(dupErr, 'Unable to check existing vault credentials.');
    const duplicate = (dupRows ?? []).some((d) => {
      const existing = d as { file_name?: string; file_size?: number };
      return (
        String(existing.file_name ?? '').toLowerCase() === validation.displayFileName.toLowerCase() &&
        Number(existing.file_size ?? 0) === file!.size
      );
    });
    if (duplicate) {
      throw new ApiError(
        `This certificate (${validation.displayFileName}) is already uploaded under "${category}". Remove the existing entry first or upload a different scan.`,
        409,
        'DUPLICATE_DOCUMENT'
      );
    }

    const docId = generateUuid();
    const storagePath = buildVaultStoragePath(authUser.id, docId, validation.safeFileName);

    const { error: uploadErr } = await client.storage
      .from(VAULT_STORAGE_BUCKET)
      .upload(storagePath, file!, {
        contentType: validation.mimeType,
        cacheControl: '0',
        upsert: false,
      });

    if (uploadErr) {
      const msg = uploadErr.message || '';
      if (/bucket not found/i.test(msg)) {
        throw new ApiError(
          `Private Storage bucket '${VAULT_STORAGE_BUCKET}' is missing. Execute supabase/document_vault_security.sql in Supabase SQL Editor first.`,
          404,
          'BUCKET_NOT_FOUND'
        );
      }
      if (/row-level security|permission denied|unauthorized/i.test(msg)) {
        throw new ApiError(
          'Storage upload denied by security policy. Execute supabase/document_vault_security.sql in Supabase SQL Editor.',
          403,
          'STORAGE_FORBIDDEN'
        );
      }
      if (/maximum allowed size|payload too large|entity too large/i.test(msg)) {
        throw new ApiError('File exceeds the 5 MB private vault upload limit.', 413, 'FILE_TOO_LARGE');
      }
      if (/mime/i.test(msg)) {
        throw new ApiError('Unsupported file MIME type. Only PDF, JPG, and PNG are allowed.', 400);
      }
      throw new ApiError('Unable to upload file to private vault storage.', 500, 'STORAGE_UPLOAD_ERROR');
    }

    const safePreviewNote = `Stored in private Supabase bucket (${validation.extension.toUpperCase()}, ${formatBytes(
      file!.size
    )}). Generate a 60-second temporary link to view.`;

    const row = {
      id: docId,
      user_id: authUser.id,
      title: title.slice(0, 140),
      category,
      file_name: validation.displayFileName,
      file_size: file!.size,
      mime_type: validation.mimeType,
      storage_path: storagePath,
      content_preview: safePreviewNote,
      verification_state: 'Pending Review',
      expiry_date,
      uploaded_at: new Date().toISOString(),
      notes: notes.slice(0, 300) || 'Private student credential.',
    };

    const { data, error } = await client.from('documents').insert(row).select('*').single();
    if (error) {
      // Roll back private storage object if metadata insert fails so no orphaned file remains
      await client.storage.from(VAULT_STORAGE_BUCKET).remove([storagePath]).catch(() => {});
      throw toApiError(error, 'Unable to save certificate metadata.');
    }

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Documents Analyzed',
      action_title: 'Stored credential in private Document Vault',
      detail: `Private storage upload recorded under category '${category}'.`,
      execution_status: 'Completed',
      scholarship_name: 'Document Vault',
    });

    return normalizeDocumentRow(data as Record<string, unknown>);
  },

  getVaultDocumentAccessUrl: async (
    docId: string,
    options?: { download?: boolean }
  ): Promise<{ url: string; expiresAt: number; mimeType: string; fileName: string }> => {
    const authUser = await requireSessionUser({ verifyServer: true });
    const client = getSupabaseClient();
    if (!isUuid(docId)) throw new ApiError('Document not found.', 404);

    const { data: docRaw, error: selErr } = await client
      .from('documents')
      .select('id,user_id,file_name,mime_type,storage_path')
      .eq('id', docId)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to authorize document access.');
    if (!docRaw) throw new ApiError('Document not found.', 404);

    const row = docRaw as {
      id: string;
      user_id: string;
      file_name?: string;
      mime_type?: string;
      storage_path?: string;
    };

    const storagePath = String(row.storage_path ?? '').trim();
    if (!storagePath) {
      throw new ApiError(
        'This entry has no private Storage file attached (legacy record). Re-upload the PDF, JPG, or PNG file to preview securely.',
        404,
        'NO_STORAGE_OBJECT'
      );
    }

    if (!isValidOwnedStoragePath(storagePath, authUser.id)) {
      throw new ApiError('Access denied: invalid document ownership path.', 403, 'INVALID_PATH');
    }

    const fileName = String(row.file_name || 'certificate');
    const { data: signed, error: signErr } = await client.storage
      .from(VAULT_STORAGE_BUCKET)
      .createSignedUrl(
        storagePath,
        SIGNED_URL_TTL_SECONDS,
        options?.download ? { download: fileName } : undefined
      );

    if (signErr || !signed?.signedUrl) {
      const msg = signErr?.message || '';
      if (/bucket not found|object not found/i.test(msg)) {
        throw new ApiError(
          'Private file could not be found in Storage. Ensure supabase/document_vault_security.sql was executed or re-upload the document.',
          404,
          'STORAGE_OBJECT_MISSING'
        );
      }
      throw new ApiError('Could not generate a temporary secure viewing link.', 403, 'SIGNED_URL_ERROR');
    }

    return {
      url: signed.signedUrl,
      expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
      mimeType: String(row.mime_type || 'application/pdf'),
      fileName,
    };
  },

  updateVaultDoc: async (id: string, data: Partial<VaultDocument>): Promise<VaultDocument> => {
    const authUser = await requireSessionUser({ verifyServer: true });
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Document not found.', 404);

    const { data: cur, error: selErr } = await client
      .from('documents')
      .select('*')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to locate certificate.');
    if (!cur) throw new ApiError('Document not found.', 404);

    const curDoc = normalizeDocumentRow(cur as Record<string, unknown>);
    const candidateState = data.verification_state ?? curDoc.verification_state;
    if (
      candidateState !== 'Verified' &&
      candidateState !== 'Pending Review' &&
      candidateState !== 'Needs Update'
    ) {
      throw new ApiError('Invalid document verification status.', 400, 'INVALID_STATUS');
    }
    const nextState = candidateState;
    const nextTitle = sanitizeMetadataText(data.title ?? curDoc.title, 140) || curDoc.title;
    const nextCategory = sanitizeMetadataText(data.category ?? curDoc.category, 80) || curDoc.category;
    const rawExpiry = sanitizeMetadataText(data.expiry_date ?? curDoc.expiry_date, 32);
    const nextExpiry = /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry) ? rawExpiry : '';
    const nextNotes = sanitizeMetadataText(data.notes ?? curDoc.notes, 300);

    const { data: updated, error: updErr } = await client
      .from('documents')
      .update({
        title: nextTitle,
        category: nextCategory,
        verification_state: nextState,
        expiry_date: nextExpiry,
        notes: nextNotes,
      })
      .eq('id', id)
      .eq('user_id', authUser.id)
      .select('*')
      .single();

    if (updErr) throw toApiError(updErr, 'Unable to update certificate status.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Documents Analyzed',
      action_title: `Updated credential status to ${nextState}`,
      detail: `Credential under '${nextCategory}' marked ${nextState}.`,
      execution_status: 'Completed',
      scholarship_name: 'Document Vault',
    });

    return normalizeDocumentRow(updated as Record<string, unknown>);
  },

  deleteVaultDoc: async (id: string): Promise<{ deleted: string }> => {
    const authUser = await requireSessionUser({ verifyServer: true });
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Document not found.', 404);

    const { data: cur, error: selErr } = await client
      .from('documents')
      .select('id,category,storage_path')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to locate certificate.');
    if (!cur) throw new ApiError('Document not found.', 404);

    const docMeta = cur as { category?: string; storage_path?: string };
    const storagePath = String(docMeta.storage_path ?? '').trim();

    if (storagePath) {
      if (!isValidOwnedStoragePath(storagePath, authUser.id)) {
        throw new ApiError('Refused delete due to invalid document ownership path.', 403, 'INVALID_PATH');
      }
      const { error: remErr } = await client.storage
        .from(VAULT_STORAGE_BUCKET)
        .remove([storagePath]);
      if (remErr) {
        throw new ApiError(
          'Could not delete the stored file from private storage. Record kept to avoid orphaned files.',
          500,
          'STORAGE_DELETE_FAILED'
        );
      }
    }

    const { error: delErr } = await client
      .from('documents')
      .delete()
      .eq('id', id)
      .eq('user_id', authUser.id);
    if (delErr) throw toApiError(delErr, 'Unable to remove certificate record.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Documents Analyzed',
      action_title: 'Removed document from private Document Vault',
      detail: `Removed '${docMeta.category || 'Document'}' record and private storage object.`,
      execution_status: 'Completed',
      scholarship_name: 'Document Vault',
    });

    return { deleted: id };
  },

  getApplications: async (): Promise<{ applications: ApplicationItem[] }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    const [profile, appsRes, schRes] = await Promise.all([
      ensureUserProfile(authUser),
      client.from('applications').select('*').eq('user_id', authUser.id),
      client.from('scholarships').select('*'),
    ]);

    if (appsRes.error) throw toApiError(appsRes.error, 'Unable to load applications.');
    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scholarship details.');

    const schById = new Map<string, RawScholarshipRecord>();
    for (const rawSch of schRes.data ?? []) {
      const sch = normalizeScholarshipRow(rawSch as Record<string, unknown>);
      schById.set(sch.id, sch);
    }

    const fillableSummary = buildFillableSummary(profile);
    const items: ApplicationItem[] = (appsRes.data ?? []).map((raw) => {
      const r = raw as Record<string, unknown>;
      const schId = String(r.scholarship_id ?? '');
      const s = schById.get(schId);
      const rawStatus = String(r.status ?? 'Drafting');
      const status: ApplicationItem['status'] =
        rawStatus === 'Documents Ready' ||
        rawStatus === 'Ready for Manual Portal Submission' ||
        rawStatus === 'Submitted (Verified Manually)' ||
        rawStatus === 'Awarded'
          ? rawStatus
          : 'Drafting';

      return {
        id: String(r.id),
        scholarship_id: schId,
        scholarship_name: s?.name ?? 'Indian Scholarship',
        provider: s?.provider ?? '',
        scheme_category: s?.scheme_category ?? '',
        state_scope: s?.state_scope ?? 'All India',
        portal_name: s?.portal_name ?? '',
        official_url: s?.official_url ?? '',
        submission_mode: s?.submission_mode ?? '',
        award_display: s?.award_display ?? '',
        award_amount: s?.award_amount ?? 0,
        deadline: s?.deadline ?? '',
        verified_source: s?.verified_source ?? false,
        status,
        progress: Number(r.progress ?? 0),
        portal_reference: String(r.portal_reference ?? ''),
        submitted_at: String(r.submitted_at ?? ''),
        next_action: String(r.next_action ?? ''),
        notes: String(r.notes ?? ''),
        checklist: parseJsonArray<ChecklistItem>(r.checklist ?? r.checklist_json),
        timeline: parseJsonArray<TimelineStep>(r.timeline ?? r.timeline_json),
        fillable_summary: fillableSummary,
        updated_at: String(r.updated_at ?? ''),
      };
    });

    items.sort((a, b) => a.deadline.localeCompare(b.deadline));
    return { applications: items };
  },

  createApplication: async (
    scholarship_id: string
  ): Promise<{ id: string; status: string; progress: number }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(scholarship_id)) throw new ApiError('Scholarship not found.', 404);

    const [schRes, existingRes, docs] = await Promise.all([
      client.from('scholarships').select('*').eq('id', scholarship_id).maybeSingle(),
      client
        .from('applications')
        .select('id')
        .eq('user_id', authUser.id)
        .eq('scholarship_id', scholarship_id)
        .maybeSingle(),
      fetchDocumentsOptional(authUser.id),
    ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to verify scholarship.');
    if (!schRes.data) throw new ApiError('Scholarship not found.', 404);
    if (existingRes.error) throw toApiError(existingRes.error, 'Unable to check tracked checklists.');
    if (existingRes.data) {
      throw new ApiError('Application checklist is already tracked.', 409, 'ALREADY_EXISTS', {
        id: (existingRes.data as { id: string }).id,
      });
    }

    const sch = normalizeScholarshipRow(schRes.data as Record<string, unknown>);
    const checklist = buildInitialChecklist(sch, docs);
    const completedCnt = checklist.filter((c) => c.completed).length;
    const progress = Math.round((completedCnt / Math.max(checklist.length, 1)) * 100);
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const timeline: TimelineStep[] = [
      {
        stage: 'Scheme Verified',
        date: today,
        status: 'completed',
        detail: `Tracked ${sch.name} (${sch.portal_name}).`,
      },
      {
        stage: 'Checklist Prepared',
        date: today,
        status: 'current',
        detail: `${completedCnt}/${checklist.length} Indian document items ready.`,
      },
      {
        stage: 'Manual Portal Submission',
        date: sch.deadline,
        status: 'upcoming',
        detail: sch.submission_mode,
      },
    ];

    const appId = generateUuid();
    const { error: insErr } = await client.from('applications').insert({
      id: appId,
      user_id: authUser.id,
      scholarship_id,
      status: 'Drafting',
      progress,
      portal_reference: '',
      submitted_at: '',
      next_action: `Complete missing documents and submit manually on ${sch.portal_name}`,
      notes: sch.submission_mode,
      checklist,
      timeline,
      updated_at: now,
    });

    if (insErr) throw toApiError(insErr, 'Unable to create application checklist.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Application Prepared',
      action_title: `Prepared manual checklist for ${sch.name}`,
      detail: `Generated ${checklist.length}-step checklist for ${sch.portal_name} (${progress}% ready).`,
      execution_status: 'Completed',
      scholarship_name: sch.name,
      scholarship_id,
    });

    return { id: appId, status: 'Drafting', progress };
  },

  updateApplication: async (
    id: string,
    data: Partial<{
      status: string;
      next_action: string;
      notes: string;
      portal_reference: string;
      manual_confirmed: boolean;
      checklist: ChecklistItem[];
    }>
  ): Promise<{
    id: string;
    status: string;
    progress: number;
    portal_reference: string;
    submitted_at: string;
  }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Application not found.', 404);

    const { data: curRaw, error: selErr } = await client
      .from('applications')
      .select('*')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to load application.');
    if (!curRaw) throw new ApiError('Application not found.', 404);

    const cur = curRaw as Record<string, unknown>;
    const schId = String(cur.scholarship_id ?? '');
    const { data: schData } = await client
      .from('scholarships')
      .select('name,portal_name,deadline')
      .eq('id', schId)
      .maybeSingle();
    const sch = (schData ?? {}) as Record<string, unknown>;
    const schName = String(sch.name ?? 'Scholarship');
    const portalName = String(sch.portal_name ?? 'Official Portal');

    const checklist = data.checklist
      ? data.checklist.map((item) => ({ ...item }))
      : parseJsonArray<ChecklistItem>(cur.checklist ?? cur.checklist_json);
    const status = data.status ?? String(cur.status ?? 'Drafting');
    const portal_reference = (
      data.portal_reference !== undefined ? data.portal_reference : String(cur.portal_reference ?? '')
    ).trim();
    let next_action = data.next_action ?? String(cur.next_action ?? '');
    const notes = data.notes ?? String(cur.notes ?? '');
    let submitted_at = String(cur.submitted_at ?? '');

    if (
      status === 'Submitted (Verified Manually)' &&
      !data.manual_confirmed &&
      !cur.submitted_at
    ) {
      throw new ApiError(
        'Manual confirmation required: confirm you submitted on the official portal before marking submitted.',
        400
      );
    }

    const completedCnt = checklist.filter((c) => c.completed).length;
    let progress = Math.round((completedCnt / Math.max(checklist.length, 1)) * 100);
    const timeline = parseJsonArray<TimelineStep>(cur.timeline ?? cur.timeline_json);
    const now = new Date().toISOString();

    if (status === 'Submitted (Verified Manually)') {
      if (!submitted_at) submitted_at = now.slice(0, 10);
      progress = 100;
      for (const item of checklist) item.completed = true;
      for (const step of timeline) step.status = 'completed';
      next_action = `Track institute/nodal officer verification on ${portalName}`;
    } else if (status === 'Awarded') {
      progress = 100;
      for (const step of timeline) step.status = 'completed';
      next_action = 'Confirm PFMS / bank disbursement credit';
    }

    const { error: updErr } = await client
      .from('applications')
      .update({
        status,
        progress,
        portal_reference,
        submitted_at,
        next_action,
        notes,
        checklist,
        timeline,
        updated_at: now,
      })
      .eq('id', id)
      .eq('user_id', authUser.id);

    if (updErr) throw toApiError(updErr, 'Unable to update application checklist.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Application Prepared',
      action_title: `Updated ${schName} to ${status} (${progress}%)`,
      detail: `Checklist: ${checklist.filter((c) => c.completed).length}/${checklist.length} done.${portal_reference ? ` Ref: ${portal_reference}` : ''}`,
      execution_status: 'Completed',
      scholarship_name: schName,
      scholarship_id: String(cur.scholarship_id ?? ''),
    });

    return { id, status, progress, portal_reference, submitted_at };
  },

  deleteApplication: async (id: string): Promise<{ deleted: string }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Application not found.', 404);

    const { data: cur, error: selErr } = await client
      .from('applications')
      .select('id')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to verify application.');
    if (!cur) throw new ApiError('Application not found.', 404);

    const { error: delErr } = await client
      .from('applications')
      .delete()
      .eq('id', id)
      .eq('user_id', authUser.id);

    if (delErr) throw toApiError(delErr, 'Unable to remove application.');
    return { deleted: id };
  },

  getAutopilot: async (): Promise<{
    config: AutopilotConfig;
    tasks: AgentTask[];
    logs: AgentLog[];
  }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    const [config, tasksRes, logsRes] = await Promise.all([
      ensureAutopilotConfig(authUser.id),
      client
        .from('agent_tasks')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false }),
      client
        .from('agent_logs')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (tasksRes.error) throw toApiError(tasksRes.error, 'Unable to load Autopilot tasks.');
    if (logsRes.error) throw toApiError(logsRes.error, 'Unable to load Autopilot logs.');

    return {
      config,
      tasks: (tasksRes.data ?? []).map((t) => normalizeTaskRow(t as Record<string, unknown>)),
      logs: (logsRes.data ?? []).map((l) => normalizeLogRow(l as Record<string, unknown>)),
    };
  },

  updateAutopilot: async (
    data: Partial<AutopilotConfig>
  ): Promise<{ config: AutopilotConfig; tasks: AgentTask[]; logs: AgentLog[] }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    const cur = await ensureAutopilotConfig(authUser.id);

    const nextActive = data.active !== undefined ? data.active : cur.active;
    const nextMinAward = Number(data.min_award ?? cur.min_award) || 0;
    const nextCadence = data.scan_cadence ?? cur.scan_cadence;

    const { error: updErr } = await client
      .from('autopilot_config')
      .update({
        active: nextActive,
        min_award: nextMinAward,
        target_degrees: data.target_degrees ?? cur.target_degrees,
        preferred_sources: data.preferred_sources ?? cur.preferred_sources,
        auto_discovery: data.auto_discovery ?? cur.auto_discovery,
        auto_eligibility: data.auto_eligibility ?? cur.auto_eligibility,
        auto_doc_check: data.auto_doc_check ?? cur.auto_doc_check,
        auto_prepare_checklist: data.auto_prepare_checklist ?? cur.auto_prepare_checklist,
        deadline_alert_days: Number(data.deadline_alert_days ?? cur.deadline_alert_days) || 30,
        scan_cadence: nextCadence,
      })
      .eq('user_id', authUser.id);

    if (updErr) throw toApiError(updErr, 'Unable to save Autopilot parameters.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Autopilot Scan',
      action_title: `Autopilot configuration ${nextActive ? 'activated' : 'paused'}`,
      detail: `Cadence: ${nextCadence}; minimum award ${formatInrAmount(nextMinAward)}.`,
      execution_status: 'Completed',
      scholarship_name: 'Autopilot Control',
    });

    return api.getAutopilot();
  },

  runAutopilotScan: async (): Promise<{
    scanned_count: number;
    eligible_matches: number;
    tasks_created: number;
    last_scan_at: string;
    next_scan_at: string;
    logs_created: AgentLog[];
  }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    const [profile, docs, config, schRes, appsRes, pendingTasksRes] = await Promise.all([
      ensureUserProfile(authUser),
      fetchDocumentsOptional(authUser.id),
      ensureAutopilotConfig(authUser.id),
      client.from('scholarships').select('*'),
      client.from('applications').select('scholarship_id').eq('user_id', authUser.id),
      client
        .from('agent_tasks')
        .select('scholarship_id,task_type')
        .eq('user_id', authUser.id)
        .eq('status', 'awaiting_approval'),
    ]);

    if (schRes.error) throw toApiError(schRes.error, 'Unable to load scholarships for scan.');
    if (appsRes.error) throw toApiError(appsRes.error, 'Unable to read tracked applications.');
    if (pendingTasksRes.error) throw toApiError(pendingTasksRes.error, 'Unable to inspect pending tasks.');

    const existingApps = new Set(
      (appsRes.data ?? []).map((r) => String((r as { scholarship_id: string }).scholarship_id))
    );
    const pendingTaskKeys = new Set(
      (pendingTasksRes.data ?? []).map((r) => {
        const row = r as { scholarship_id: string; task_type: string };
        return `${row.scholarship_id}::${row.task_type}`;
      })
    );

    let evaluatedCount = 0;
    let eligibleMatches = 0;
    let tasksCreated = 0;
    const logsCreated: AgentLog[] = [];

    for (const rawRow of schRes.data ?? []) {
      const sch = normalizeScholarshipRow(rawRow as Record<string, unknown>);
      if (sch.award_amount < config.min_award) continue;
      if (
        config.target_degrees.length > 0 &&
        !config.target_degrees.some((deg) => sch.degree_levels.includes(deg))
      ) {
        continue;
      }

      evaluatedCount += 1;
      const evalRes = evaluateScholarship(sch, profile, docs);

      if (
        evalRes.eligibility_status === 'Eligible' ||
        evalRes.eligibility_status === 'Potentially eligible'
      ) {
        eligibleMatches += 1;

        if (
          config.auto_prepare_checklist &&
          !existingApps.has(sch.id) &&
          !pendingTaskKeys.has(`${sch.id}::application`) &&
          evalRes.days_until_deadline >= 0 &&
          evalRes.days_until_deadline <= config.deadline_alert_days
        ) {
          const { error: taskErr } = await client.from('agent_tasks').insert({
            id: generateUuid(),
            user_id: authUser.id,
            title: `Prepare Checklist for ${sch.name}`,
            description: `Status: ${evalRes.eligibility_status} (${evalRes.match_percentage}% fit) with ${evalRes.days_until_deadline} days left before ${sch.deadline}. Approve to prepare manual filing checklist for ${sch.portal_name}.`,
            task_type: 'application',
            scholarship_id: sch.id,
            status: 'awaiting_approval',
            payload: { scholarship_id: sch.id, action: 'create_application' },
            created_at: new Date().toISOString(),
            resolved_at: '',
          });

          if (!taskErr) {
            tasksCreated += 1;
            const log = await insertAgentLogSafe(authUser.id, {
              action_type: 'Deadline Monitored',
              action_title: `Flagged ${evalRes.days_until_deadline}-day portal deadline`,
              detail: `Prepared manual submission checklist approval for ${sch.portal_name} (${sch.award_display}).`,
              execution_status: 'Needs Action',
              scholarship_name: sch.name,
              scholarship_id: sch.id,
            });
            if (log) logsCreated.push(log);
          }
        }
      }
    }

    const pendingDocs = docs.filter((d) => d.verification_state !== 'Verified');
    if (config.auto_doc_check) {
      const docLog = await insertAgentLogSafe(authUser.id, {
        action_type: 'Documents Analyzed',
        action_title: `Audited ${docs.length} Indian vault credentials`,
        detail:
          docs.length === 0
            ? 'No documents uploaded yet; add certificates required by your target schemes.'
            : `${docs.length - pendingDocs.length} verified, ${pendingDocs.length} awaiting review.`,
        execution_status: pendingDocs.length > 0 ? 'Flagged' : 'Completed',
        scholarship_name: 'Document Vault',
      });
      if (docLog) logsCreated.push(docLog);
    }

    const now = new Date();
    const lastScanAt = now.toISOString();
    const nextScanAt = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();

    const { error: cfgErr } = await client
      .from('autopilot_config')
      .update({ last_scan_at: lastScanAt, next_scan_at: nextScanAt })
      .eq('user_id', authUser.id);
    if (cfgErr) throw toApiError(cfgErr, 'Unable to record Autopilot scan timestamp.');

    const scanLog = await insertAgentLogSafe(authUser.id, {
      action_type: 'Autopilot Scan',
      action_title: `Completed India scheme sweep across ${evaluatedCount} programs`,
      detail: `Found ${eligibleMatches} eligible/potentially eligible schemes; queued ${tasksCreated} approval task(s).`,
      execution_status: 'Completed',
      scholarship_name: `${evaluatedCount} Indian Schemes`,
    });
    if (scanLog) logsCreated.push(scanLog);

    return {
      scanned_count: evaluatedCount,
      eligible_matches: eligibleMatches,
      tasks_created: tasksCreated,
      last_scan_at: lastScanAt,
      next_scan_at: nextScanAt,
      logs_created: logsCreated,
    };
  },

  approveTask: async (id: string): Promise<{ id: string; status: string }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Task not found.', 404);

    const { data: taskRaw, error: selErr } = await client
      .from('agent_tasks')
      .select('*')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to load task.');
    if (!taskRaw) throw new ApiError('Task not found.', 404);

    const task = normalizeTaskRow(taskRaw as Record<string, unknown>);
    const schId = task.payload.scholarship_id || task.scholarship_id;
    const action = task.payload.action || 'create_application';

    if (action === 'create_application' && schId) {
      try {
        await api.createApplication(schId);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 409)) throw err;
      }
    } else if (action === 'save_scholarship' && schId && isUuid(schId)) {
      const { data: existingSaved } = await client
        .from('saved_scholarships')
        .select('id')
        .eq('user_id', authUser.id)
        .eq('scholarship_id', schId)
        .maybeSingle();
      if (!existingSaved) {
        await client
          .from('saved_scholarships')
          .insert({ id: generateUuid(), user_id: authUser.id, scholarship_id: schId });
      }
    }

    const now = new Date().toISOString();
    const { error: updErr } = await client
      .from('agent_tasks')
      .update({ status: 'completed', resolved_at: now })
      .eq('id', id)
      .eq('user_id', authUser.id);
    if (updErr) throw toApiError(updErr, 'Unable to complete task.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Task Completed',
      action_title: `Approved & prepared: ${task.title}`,
      detail: task.description,
      execution_status: 'Completed',
      scholarship_name: task.title,
      scholarship_id: schId,
    });

    return { id, status: 'completed' };
  },

  dismissTask: async (id: string): Promise<{ id: string; status: string }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();
    if (!isUuid(id)) throw new ApiError('Task not found.', 404);

    const { data: taskRaw, error: selErr } = await client
      .from('agent_tasks')
      .select('id,title,scholarship_id')
      .eq('id', id)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (selErr) throw toApiError(selErr, 'Unable to find task.');
    if (!taskRaw) throw new ApiError('Task not found.', 404);

    const meta = taskRaw as { title?: string; scholarship_id?: string };
    const { error: updErr } = await client
      .from('agent_tasks')
      .update({ status: 'dismissed', resolved_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', authUser.id);
    if (updErr) throw toApiError(updErr, 'Unable to dismiss task.');

    await insertAgentLogSafe(authUser.id, {
      action_type: 'Task Completed',
      action_title: `Dismissed agent recommendation: ${meta.title || id}`,
      detail: 'Dismissed by student.',
      execution_status: 'Completed',
      scholarship_name: meta.title || '',
      scholarship_id: meta.scholarship_id || '',
    });

    return { id, status: 'dismissed' };
  },

  getActivity: async (params?: {
    action_type?: string;
    status?: string;
  }): Promise<{ logs: AgentLog[] }> => {
    const authUser = await requireSessionUser();
    const client = getSupabaseClient();

    let query = client
      .from('agent_logs')
      .select('*')
      .eq('user_id', authUser.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (params?.action_type && params.action_type !== 'All') {
      query = query.eq('action_type', params.action_type);
    }
    if (params?.status && params.status !== 'All') {
      query = query.eq('execution_status', params.status);
    }

    const { data, error } = await query;
    if (error) throw toApiError(error, 'Unable to load activity log.');

    return {
      logs: (data ?? []).map((r) => normalizeLogRow(r as Record<string, unknown>)),
    };
  },
};

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
