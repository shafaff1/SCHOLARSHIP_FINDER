import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingCards,
  Modal,
  ProgressBar,
  Select,
  Timeline,
  useToast,
} from '../components/ui';
import { api, formatShortDate } from '../lib/api';
import type { ApplicationItem, Scholarship } from '../types';

const STATUS_OPTIONS = [
  'Drafting',
  'Documents Ready',
  'Ready for Manual Portal Submission',
  'Awarded',
];

export function ApplicationsPage() {
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [availableScholarships, setAvailableScholarships] = useState<Scholarship[]>([]);
  const [newSchId, setNewSchId] = useState('');

  // Manual submission confirmation modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [portalRefInput, setPortalRefInput] = useState('');
  const [manualChecked, setManualChecked] = useState(false);

  const { notify } = useToast();

  const loadApps = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setLoadError('');
      try {
        const res = await api.getApplications();
        setApplications(res.applications);
        setSelectedId((prev) =>
          res.applications.some((a) => a.id === prev)
            ? prev
            : res.applications[0]?.id || ''
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to load applications';
        if (!silent) setLoadError(msg);
        notify(msg, 'info');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  const openAddModal = async () => {
    setAddModalOpen(true);
    try {
      const res = await api.getScholarships({ sort: 'match', verified: true });
      const untracked = res.items.filter(
        (s) => !s.application_status && s.days_until_deadline >= 0
      );
      setAvailableScholarships(untracked);
      setNewSchId(untracked[0]?.id || '');
    } catch {
      // ignore
    }
  };

  const handleCreate = async () => {
    if (!newSchId) return;
    try {
      const res = await api.createApplication(newSchId);
      notify('Checklist prepared for manual portal filing.');
      setAddModalOpen(false);
      await loadApps();
      setSelectedId(res.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to prepare checklist', 'info');
    }
  };

  const handleToggleChecklist = async (app: ApplicationItem, itemId: string) => {
    const nextChecklist = app.checklist.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    try {
      await api.updateApplication(app.id, { checklist: nextChecklist });
      await loadApps(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to update checklist', 'info');
    }
  };

  const handleStatusChange = async (app: ApplicationItem, status: string) => {
    try {
      await api.updateApplication(app.id, { status });
      notify(`Updated ${app.scholarship_name} to ${status}.`);
      await loadApps(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to update status', 'info');
    }
  };

  const handleConfirmManualSubmission = async () => {
    if (!selected || !manualChecked) return;
    try {
      await api.updateApplication(selected.id, {
        status: 'Submitted (Verified Manually)',
        portal_reference: portalRefInput.trim(),
        manual_confirmed: true,
      });
      notify('Recorded verified manual portal submission.');
      setSubmitModalOpen(false);
      setPortalRefInput('');
      setManualChecked(false);
      await loadApps(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to confirm submission', 'info');
    }
  };

  const handleDelete = async (app: ApplicationItem) => {
    try {
      await api.deleteApplication(app.id);
      notify(`Removed ${app.scholarship_name} from tracker.`);
      await loadApps(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to remove application', 'info');
    }
  };

  const copyText = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => notify(`Copied ${label} for portal entry.`),
      () => notify('Copy ready from field.')
    );
  };

  const selected = applications.find((a) => a.id === selectedId) || applications[0];

  return (
    <AppShell
      title="Indian Portal Applications & Checklists"
      subtitle="Prepared checklists, fillable profile fields, and official portal links for NSP, State SSP, CSR, and Trust schemes"
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={openAddModal}
          icon={<Plus className="w-3.5 h-3.5" />}
        >
          Prepare Scheme Checklist
        </Button>
      }
    >
      {loading ? (
        <LoadingCards count={4} />
      ) : loadError ? (
        <ErrorState
          title="Unable to load applications"
          message={loadError}
          onRetry={() => loadApps()}
        />
      ) : applications.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="w-5 h-5" />}
          title="No Indian scholarship checklists prepared"
          description="Prepare an application checklist from India Discovery to organize documents and portal details."
          action={
            <Button variant="primary" size="sm" onClick={openAddModal}>
              Prepare First Checklist
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 5 cols: Application Cards */}
          <div className="lg:col-span-5 space-y-3">
            {applications.map((app) => {
              const isSelected = selected?.id === app.id;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedId(app.id)}
                  className={`w-full text-left rounded-xl p-4 sm:p-5 border transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#6A7E3F]/[0.08] border-[#6A7E3F] shadow-[0_6px_20px_-8px_rgba(76,92,45,0.18)]'
                      : 'bg-[#FBF6F6] border-[#6A7E3F]/22 hover:border-[#6A7E3F]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <h3 className="font-montserrat font-semibold text-sm sm:text-base text-[#4C5C2D] truncate">
                        {app.scholarship_name}
                      </h3>
                      <p className="text-xs font-dm text-[#6A7E3F] font-medium truncate">
                        {app.portal_name} · {app.award_display}
                      </p>
                    </div>
                    <Badge
                      tone={
                        app.status === 'Submitted (Verified Manually)' || app.status === 'Awarded'
                          ? 'solid'
                          : 'primary'
                      }
                    >
                      {app.progress}%
                    </Badge>
                  </div>

                  <ProgressBar value={app.progress} showValue={false} height="h-1.5" />

                  <div className="flex items-center justify-between gap-2 text-[11px] font-dm text-[#4C5C2D]/70 mt-2.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#6A7E3F]" />
                      Due {formatShortDate(app.deadline)}
                    </span>
                    <span className="truncate max-w-[190px] text-[#4C5C2D]">
                      {app.status}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right 7 cols: Selected Workflow Detail */}
          {selected && (
            <Card padding="lg" className="lg:col-span-7 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#6A7E3F]/16 pb-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="primary">{selected.status}</Badge>
                    <Badge tone="subtle">{selected.scheme_category}</Badge>
                    {selected.portal_reference && (
                      <Badge tone="outline">Ref: {selected.portal_reference}</Badge>
                    )}
                  </div>
                  <h2 className="font-montserrat font-bold text-xl text-[#4C5C2D]">
                    {selected.scholarship_name}
                  </h2>
                  <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/75">
                    {selected.provider} · {selected.award_display}
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {selected.status !== 'Submitted (Verified Manually)' && (
                    <div className="flex-1 sm:flex-none sm:w-56">
                      <Select
                        aria-label="Preparation stage"
                        value={selected.status}
                        onChange={(e) => handleStatusChange(selected, e.target.value)}
                        options={STATUS_OPTIONS.map((s) => ({ label: s, value: s }))}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(selected)}
                    aria-label="Remove application"
                    className="p-2.5 rounded-lg border border-[#6A7E3F]/22 text-[#4C5C2D]/65 hover:text-[#4C5C2D] hover:bg-[#4C5C2D]/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Manual Submission Transparency Notice */}
              <div className="rounded-xl border border-[#6A7E3F]/28 bg-[#6A7E3F]/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-dm font-semibold text-[#4C5C2D]">
                      Manual Submission Required ({selected.portal_name})
                    </p>
                    <p className="text-xs font-dm text-[#4C5C2D]/76 leading-relaxed">
                      {selected.submission_mode}. ScholarFind AI prepares your verified checklist and
                      fillable fields; submit on the official portal and log your confirmation ID below.
                    </p>
                  </div>
                </div>
                {selected.verified_source && selected.official_url && (
                  <a
                    href={selected.official_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0"
                  >
                    <Button
                      variant="deep"
                      size="sm"
                      icon={<ExternalLink className="w-3.5 h-3.5" />}
                    >
                      Open Official Portal
                    </Button>
                  </a>
                )}
              </div>

              {/* Fillable Details for Official Portals */}
              <div className="space-y-2.5">
                <h3 className="font-montserrat font-semibold text-sm text-[#4C5C2D]">
                  Prepared Fillable Details for {selected.portal_name}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(selected.fillable_summary).map(([key, val]) => (
                    <div
                      key={key}
                      className="rounded-lg bg-[#6A7E3F]/[0.04] border border-[#6A7E3F]/16 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="block text-[10px] font-dm font-semibold uppercase tracking-wider text-[#4C5C2D]/60">
                          {key}
                        </span>
                        <span className="block text-xs font-dm font-medium text-[#4C5C2D] truncate">
                          {val}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(key, val)}
                        title={`Copy ${key}`}
                        className="p-1.5 rounded text-[#6A7E3F] hover:bg-[#6A7E3F]/12 cursor-pointer shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Document Checklist */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                    Scheme Document & Portal Checklist
                  </h3>
                  <span className="text-xs font-dm font-semibold text-[#6A7E3F] tabular-nums">
                    {selected.checklist.filter((c) => c.completed).length}/{selected.checklist.length}{' '}
                    completed
                  </span>
                </div>

                <div className="space-y-2">
                  {selected.checklist.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleToggleChecklist(selected, item.id)}
                      className={`w-full flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition cursor-pointer ${
                        item.completed
                          ? 'bg-[#6A7E3F]/[0.07] border-[#6A7E3F]/30'
                          : 'bg-[#FBF6F6] border-[#6A7E3F]/20 hover:border-[#6A7E3F]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 transition ${
                            item.completed
                              ? 'bg-[#6A7E3F] border-[#6A7E3F] text-[#FBF6F6]'
                              : 'border-[#6A7E3F]/45 bg-[#FBF6F6]'
                          }`}
                        >
                          {item.completed && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <span
                          className={`text-sm font-dm ${
                            item.completed ? 'text-[#4C5C2D] line-through opacity-75' : 'text-[#4C5C2D]'
                          }`}
                        >
                          {item.label}
                        </span>
                      </div>
                      <Badge tone="subtle" className="shrink-0">
                        {item.category}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>

              {/* Timeline */}
              <div className="space-y-3 pt-2 border-t border-[#6A7E3F]/16">
                <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Application Workflow Timeline
                </h3>
                <Timeline steps={selected.timeline} />
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#6A7E3F]/16">
                <Link to={`/eligibility/${selected.scholarship_id}`}>
                  <Button variant="secondary" size="sm">
                    Inspect Eligibility Rules
                  </Button>
                </Link>

                {selected.status !== 'Submitted (Verified Manually)' &&
                selected.status !== 'Awarded' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setSubmitModalOpen(true)}
                    icon={<Send className="w-3.5 h-3.5" />}
                  >
                    Confirm Manual Portal Submission
                  </Button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-dm font-semibold text-[#6A7E3F]">
                    <CheckCircle2 className="w-4 h-4" />
                    Submitted on {formatShortDate(selected.submitted_at)}
                    {selected.portal_reference ? ` (${selected.portal_reference})` : ''}
                  </span>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Manual Submission Confirmation Modal */}
      <Modal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        title="Verify Manual Portal Submission"
        subtitle="ScholarFind AI never marks an application submitted unless you completed it on the official portal"
        maxWidth="max-w-lg"
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/82">
              Confirm that you have manually submitted your application for{' '}
              <strong>{selected.scholarship_name}</strong> on{' '}
              <strong>{selected.portal_name}</strong>.
            </p>
            <Input
              label="Portal Application / Reference ID (Recommended)"
              placeholder="e.g. TN2026270019482 or NSP-OTR-88241"
              value={portalRefInput}
              onChange={(e) => setPortalRefInput(e.target.value)}
            />
            <label className="flex items-start gap-2.5 text-xs font-dm text-[#4C5C2D] cursor-pointer">
              <input
                type="checkbox"
                checked={manualChecked}
                onChange={(e) => setManualChecked(e.target.checked)}
                className="mt-0.5 accent-[#6A7E3F]"
              />
              <span>
                I verify that I personally submitted the final application and uploaded required
                documents on the official portal.
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setSubmitModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!manualChecked}
                onClick={handleConfirmManualSubmission}
              >
                Record Verified Submission
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Prepare New Checklist Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Prepare Indian Scheme Checklist"
        subtitle="Creates a scheme-specific certificate checklist synced with your Vault"
        maxWidth="max-w-lg"
      >
        {availableScholarships.length === 0 ? (
          <p className="text-sm font-dm text-[#4C5C2D]/78">
            All open verified Indian scholarships are already tracked in your Applications view.
          </p>
        ) : (
          <div className="space-y-4">
            <Select
              label="Select Verified Indian Scheme"
              value={newSchId}
              onChange={(e) => setNewSchId(e.target.value)}
              options={availableScholarships.map((s) => ({
                label: `${s.name} — ${s.eligibility_status} (${s.award_display})`,
                value: s.id,
              }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setAddModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleCreate}>
                Prepare Checklist
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
