import type {
  AgentLog,
  AgentTask,
  ApplicationItem,
  AuthUser,
  AutopilotConfig,
  ChecklistItem,
  DashboardData,
  EligibilityDetailResponse,
  MissingDocumentRef,
  PublicOverview,
  Scholarship,
  StudentProfile,
  VaultDocument,
} from '../types';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';
const API_BASE = `${API_ORIGIN}/api`;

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

async function request<T>(path: string, init?: RequestInit, skipUnauthorizedHook = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Network connection error. Confirm the ScholarFind API server is reachable.', 0, 'NETWORK_ERROR');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    let extra: Record<string, unknown> | undefined;
    try {
      const err = await res.json();
      if (err?.error) message = err.error;
      if (err?.code) code = err.code;
      extra = err;
    } catch {
      // keep default
    }
    if (res.status === 401 && !skipUnauthorizedHook && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(message, res.status, code, extra);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getPublicOverview: () => request<PublicOverview>('/public/overview', undefined, true),

  auth: {
    me: () =>
      request<{ authenticated: boolean; user: AuthUser; onboarding_completed: boolean }>(
        '/auth/me',
        undefined,
        true
      ),
    signup: (data: {
      full_name: string;
      email: string;
      password: string;
      confirm_password: string;
      accept_terms: boolean;
    }) =>
      request<{
        user: AuthUser;
        onboarding_completed: boolean;
        requires_verification: boolean;
        email_sent: boolean;
        message: string;
        dev_verification_link?: string;
      }>('/auth/signup', { method: 'POST', body: JSON.stringify(data) }, true),
    login: (data: { email: string; password: string }) =>
      request<{ user: AuthUser; onboarding_completed: boolean }>(
        '/auth/login',
        { method: 'POST', body: JSON.stringify(data) },
        true
      ),
    logout: () => request<{ logged_out: boolean }>('/auth/logout', { method: 'POST' }, true),
    logoutAll: () => request<{ logged_out_all: boolean }>('/auth/logout-all', { method: 'POST' }),
    verifyEmail: (token: string) =>
      request<{
        verified: boolean;
        user: AuthUser;
        onboarding_completed: boolean;
        message: string;
      }>('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }, true),
    resendVerification: (email: string) =>
      request<{ message: string; email_sent: boolean; dev_verification_link?: string }>(
        '/auth/resend-verification',
        { method: 'POST', body: JSON.stringify({ email }) },
        true
      ),
    forgotPassword: (email: string) =>
      request<{ message: string; email_sent: boolean; dev_reset_link?: string }>(
        '/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email }) },
        true
      ),
    resetPassword: (data: { token: string; password: string; confirm_password: string }) =>
      request<{ reset: boolean; message: string }>(
        '/auth/reset-password',
        { method: 'POST', body: JSON.stringify(data) },
        true
      ),
    changePassword: (data: {
      current_password: string;
      new_password: string;
      confirm_password: string;
    }) =>
      request<{ changed: boolean; message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  getDashboard: () => request<DashboardData>('/dashboard'),
  getProfile: () => request<StudentProfile>('/profile'),
  updateProfile: (data: Partial<StudentProfile>) =>
    request<StudentProfile>('/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getScholarships: (params?: Record<string, string | boolean | number>) => {
    const sp = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== false && v !== 0) {
          sp.set(k, String(v));
        }
      });
    }
    const qs = sp.toString();
    return request<{ items: Scholarship[]; total: number }>(`/scholarships${qs ? `?${qs}` : ''}`);
  },

  toggleSaveScholarship: (id: string) =>
    request<{ id: string; saved: boolean }>(`/scholarships/${id}/toggle-save`, {
      method: 'POST',
    }),

  getEligibility: (id: string) => request<EligibilityDetailResponse>(`/eligibility/${id}`),

  getVault: () => request<{ documents: VaultDocument[]; missing: MissingDocumentRef[] }>('/vault'),
  uploadVaultDoc: (formData: FormData) =>
    request<VaultDocument>('/vault/upload', {
      method: 'POST',
      body: formData,
    }),
  updateVaultDoc: (id: string, data: Partial<VaultDocument>) =>
    request<VaultDocument>(`/vault/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteVaultDoc: (id: string) =>
    request<{ deleted: string }>(`/vault/${id}`, {
      method: 'DELETE',
    }),

  getApplications: () => request<{ applications: ApplicationItem[] }>('/applications'),
  createApplication: (scholarship_id: string) =>
    request<{ id: string; status: string; progress: number }>('/applications', {
      method: 'POST',
      body: JSON.stringify({ scholarship_id }),
    }),
  updateApplication: (
    id: string,
    data: Partial<{
      status: string;
      next_action: string;
      notes: string;
      portal_reference: string;
      manual_confirmed: boolean;
      checklist: ChecklistItem[];
    }>
  ) =>
    request<{
      id: string;
      status: string;
      progress: number;
      portal_reference: string;
      submitted_at: string;
    }>(`/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteApplication: (id: string) =>
    request<{ deleted: string }>(`/applications/${id}`, {
      method: 'DELETE',
    }),

  getAutopilot: () =>
    request<{ config: AutopilotConfig; tasks: AgentTask[]; logs: AgentLog[] }>('/autopilot'),
  updateAutopilot: (data: Partial<AutopilotConfig>) =>
    request<{ config: AutopilotConfig; tasks: AgentTask[]; logs: AgentLog[] }>('/autopilot', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  runAutopilotScan: () =>
    request<{
      scanned_count: number;
      eligible_matches: number;
      tasks_created: number;
      last_scan_at: string;
      next_scan_at: string;
      logs_created: AgentLog[];
    }>('/autopilot/scan', { method: 'POST' }),
  approveTask: (id: string) =>
    request<{ id: string; status: string }>(`/autopilot/tasks/${id}/approve`, { method: 'POST' }),
  dismissTask: (id: string) =>
    request<{ id: string; status: string }>(`/autopilot/tasks/${id}/dismiss`, { method: 'POST' }),

  getActivity: (params?: { action_type?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.action_type && params.action_type !== 'All') sp.set('action_type', params.action_type);
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    const qs = sp.toString();
    return request<{ logs: AgentLog[] }>(`/activity${qs ? `?${qs}` : ''}`);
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
