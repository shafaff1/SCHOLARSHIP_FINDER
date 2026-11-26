import type {
  AgentLog,
  AgentTask,
  ApplicationItem,
  AutopilotConfig,
  ChecklistItem,
  DashboardData,
  EligibilityDetailResponse,
  MissingDocumentRef,
  Scholarship,
  StudentProfile,
  VaultDocument,
} from '../types';

const API_BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.error) message = err.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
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

export function formatCurrency(amount: number): string {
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
