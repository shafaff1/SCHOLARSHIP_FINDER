import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FolderLock,
  HelpCircle,
  Scale,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  Input,
  LoadingDashboard,
  ProgressBar,
  Select,
  useToast,
} from '../components/ui';
import { eligibilityTone } from '../components/ui/ScholarshipCard';
import { api, formatShortDate } from '../lib/api';
import type { EligibilityDetailResponse, Scholarship } from '../types';

export function EligibilityPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [allScholarships, setAllScholarships] = useState<Scholarship[]>([]);
  const [selectedId, setSelectedId] = useState<string>(id || '');
  const [detail, setDetail] = useState<EligibilityDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [creatingApp, setCreatingApp] = useState(false);
  const [missingEdits, setMissingEdits] = useState<Record<string, string>>({});
  const [savingField, setSavingField] = useState(false);

  useEffect(() => {
    api
      .getScholarships({ sort: 'match' })
      .then((res) => {
        setAllScholarships(res.items);
        if (!id && res.items.length > 0) {
          setSelectedId(res.items[0].id);
        }
      })
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (id) setSelectedId(id);
  }, [id]);

  const loadDetail = useCallback(
    async (targetId: string) => {
      if (!targetId) return;
      setLoading(true);
      try {
        const res = await api.getEligibility(targetId);
        setDetail(res);
        setMissingEdits({});
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Unable to load eligibility analysis', 'info');
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  const handleSelectChange = (newId: string) => {
    setSelectedId(newId);
    navigate(`/eligibility/${newId}`);
  };

  const handleTrackApp = async () => {
    if (!detail) return;
    setCreatingApp(true);
    try {
      await api.createApplication(detail.scholarship.id);
      notify('Manual submission checklist initialized.');
      await loadDetail(detail.scholarship.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not prepare checklist', 'info');
    } finally {
      setCreatingApp(false);
    }
  };

  const handleSaveMissingProfile = async () => {
    if (!detail) return;
    const updates = Object.fromEntries(
      Object.entries(missingEdits).filter(([, v]) => v.trim().length > 0)
    );
    if (Object.keys(updates).length === 0) return;

    setSavingField(true);
    try {
      await api.updateProfile(updates);
      notify('Indian student profile updated and eligibility recalculated.');
      await loadDetail(detail.scholarship.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to update profile', 'info');
    } finally {
      setSavingField(false);
    }
  };

  const ev = detail?.evaluation;
  const sch = detail?.scholarship;
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ev
    ? ringCircumference - (ev.match_percentage / 100) * ringCircumference
    : ringCircumference;

  return (
    <AppShell
      title="Indian Eligibility Analysis"
      subtitle="Transparent rule verification across nationality, state domicile, ₹ income ceiling, marks, and certificates"
      actions={
        allScholarships.length > 0 ? (
          <div className="w-64 sm:w-80">
            <Select
              aria-label="Select scholarship to analyze"
              value={selectedId}
              onChange={(e) => handleSelectChange(e.target.value)}
              options={allScholarships.map((s) => ({
                label: `${s.name} — ${s.eligibility_status}`,
                value: s.id,
              }))}
            />
          </div>
        ) : undefined
      }
    >
      {loading || !detail || !ev || !sch ? (
        <LoadingDashboard />
      ) : (
        <div className="space-y-6">
          <Card padding="lg" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-3 flex items-center gap-5">
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="rgba(106, 126, 63, 0.16)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke={
                      ev.eligibility_status === 'Not eligible' ||
                      ev.eligibility_status === 'Expired' ||
                      ev.eligibility_status === 'Not verified'
                        ? '#4C5C2D'
                        : '#6A7E3F'
                    }
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-dm font-bold text-2xl text-[#4C5C2D] tabular-nums">
                    {ev.match_percentage}%
                  </span>
                  <span className="text-[10px] font-dm uppercase tracking-wider text-[#4C5C2D]/65">
                    Criteria Fit
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 lg:hidden">
                <Badge tone={eligibilityTone(ev.eligibility_status)}>
                  {ev.eligibility_status}
                </Badge>
                <p className="text-xs font-dm text-[#4C5C2D]/72">
                  Due {formatShortDate(sch.deadline)} (
                  {ev.days_until_deadline >= 0 ? `${ev.days_until_deadline}d left` : 'Expired'})
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-2.5">
              <div className="hidden lg:flex flex-wrap items-center gap-2">
                <Badge tone={eligibilityTone(ev.eligibility_status)}>
                  {ev.eligibility_status}
                </Badge>
                {sch.verified_source ? (
                  <Badge tone="subtle" icon={<ShieldCheck className="w-3.5 h-3.5 text-[#6A7E3F]" />}>
                    Official Verified: {sch.source_domain}
                  </Badge>
                ) : (
                  <Badge tone="solid" icon={<AlertTriangle className="w-3.5 h-3.5" />}>
                    Unverified Source
                  </Badge>
                )}
                <Badge tone="outline">
                  {sch.scheme_category} · {sch.state_scope}
                </Badge>
              </div>

              <h2 className="font-montserrat font-bold text-xl sm:text-2xl text-[#4C5C2D]">
                {sch.name}
              </h2>
              <p className="text-sm font-dm text-[#4C5C2D]/78">
                {sch.provider} · <span className="font-semibold text-[#6A7E3F]">{sch.award_display}</span>
              </p>

              <div className="rounded-lg bg-[#6A7E3F]/[0.06] border border-[#6A7E3F]/20 p-3.5 mt-2">
                <div className="flex items-center gap-1.5 text-xs font-dm font-semibold text-[#6A7E3F] mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Eligibility Decision Rationale
                </div>
                <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/88 leading-relaxed">
                  {ev.ai_explanation}
                </p>
              </div>

              <div className="text-xs font-dm text-[#4C5C2D]/75 space-y-1 pt-1">
                <p>
                  <strong className="text-[#4C5C2D]">Portal & Submission:</strong> {sch.submission_mode}
                </p>
                <p>
                  <strong className="text-[#4C5C2D]">Renewal Rule:</strong> {sch.renewal_rule}
                </p>
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-col gap-2.5">
              <div className="rounded-lg border border-[#6A7E3F]/20 bg-[#6A7E3F]/[0.04] p-3">
                <ProgressBar
                  value={ev.doc_readiness_percentage}
                  label="Scheme Certificate Readiness"
                  height="h-1.5"
                />
              </div>

              {detail.application ? (
                <Link to="/applications">
                  <Button variant="deep" className="w-full" icon={<FileCheck2 className="w-4 h-4" />}>
                    Open Checklist ({detail.application.progress}%)
                  </Button>
                </Link>
              ) : (
                <Button
                  variant="primary"
                  className="w-full"
                  loading={creatingApp}
                  disabled={!sch.verified_source || ev.days_until_deadline < 0}
                  onClick={handleTrackApp}
                  icon={<Scale className="w-4 h-4" />}
                >
                  {ev.days_until_deadline < 0
                    ? 'Scheme Expired'
                    : !sch.verified_source
                      ? 'Unverified Scheme'
                      : 'Prepare Portal Checklist'}
                </Button>
              )}

              {sch.verified_source && sch.official_url && (
                <a href={sch.official_url} target="_blank" rel="noopener noreferrer">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    icon={<ExternalLink className="w-3.5 h-3.5" />}
                  >
                    Open {sch.portal_name}
                  </Button>
                </a>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-5">
              <Card padding="md" className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#6A7E3F]" />
                    Passed Rules ({ev.eligible_criteria.length})
                  </h3>
                  <Badge tone="primary">Verified Match</Badge>
                </div>

                {ev.eligible_criteria.length === 0 ? (
                  <p className="text-xs font-dm text-[#4C5C2D]/70">
                    No criteria verified under current profile values.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {ev.eligible_criteria.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg bg-[#6A7E3F]/[0.06] border border-[#6A7E3F]/22 p-3.5 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="text-sm font-dm font-semibold text-[#4C5C2D]">{c.label}</p>
                          <p className="text-xs font-dm text-[#4C5C2D]/75">{c.detail}</p>
                        </div>
                        <span className="text-[11px] font-dm font-medium px-2 py-0.5 rounded bg-[#FBF6F6] border border-[#6A7E3F]/25 text-[#4C5C2D] shrink-0">
                          {c.actual.slice(0, 26)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {ev.failed_criteria.length > 0 && (
                <Card padding="md" className="space-y-3.5 border-[#4C5C2D]/35">
                  <div className="flex items-center justify-between">
                    <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-[#4C5C2D]" />
                      Failed Criteria ({ev.failed_criteria.length})
                    </h3>
                    <Badge tone="solid">Not Met</Badge>
                  </div>

                  <div className="space-y-2.5">
                    {ev.failed_criteria.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg bg-[#4C5C2D]/[0.07] border border-[#4C5C2D]/28 p-3.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-dm font-semibold text-[#4C5C2D]">{c.label}</p>
                          <span className="text-xs font-dm text-[#4C5C2D]/75">
                            Required: {c.expected} · Profile: {c.actual}
                          </span>
                        </div>
                        <p className="text-xs font-dm text-[#4C5C2D]/82">{c.detail}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {(ev.unknown_criteria.length > 0 || ev.missing_info.length > 0) && (
                <Card tone="tinted" padding="md" className="space-y-4 border-dashed">
                  <div className="flex items-center justify-between">
                    <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[#6A7E3F]" />
                      More Information Required ({ev.unknown_criteria.length})
                    </h3>
                    <Badge tone="dashed">Never Assumed</Badge>
                  </div>

                  <div className="space-y-3">
                    {ev.missing_info.map((info) => (
                      <div
                        key={info.field}
                        className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/24 p-3.5 space-y-2"
                      >
                        <p className="text-xs font-dm text-[#4C5C2D]/75">{info.reason}</p>
                        <Input
                          label={`Specify ${info.label}`}
                          placeholder={
                            info.field === 'special_category'
                              ? 'e.g. None, Orphan, Armed Forces Ward, or COVID-affected'
                              : `Enter ${info.label.toLowerCase()}...`
                          }
                          value={missingEdits[info.field] || ''}
                          onChange={(e) =>
                            setMissingEdits((prev) => ({ ...prev, [info.field]: e.target.value }))
                          }
                        />
                      </div>
                    ))}
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    loading={savingField}
                    onClick={handleSaveMissingProfile}
                  >
                    Save & Re-evaluate Eligibility
                  </Button>
                </Card>
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              <Card padding="md" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                      <FolderLock className="w-4 h-4 text-[#6A7E3F]" />
                      Scheme-Specific Document Checklist
                    </h3>
                    <p className="text-xs font-dm text-[#4C5C2D]/68 mt-0.5">
                      Only certificates required by this scheme are checked
                    </p>
                  </div>
                  <Link
                    to="/vault"
                    className="text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] inline-flex items-center gap-1"
                  >
                    Vault <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className="space-y-2.5">
                  {ev.required_docs_status.map((doc) => (
                    <div
                      key={doc.category}
                      className="rounded-lg border border-[#6A7E3F]/20 bg-[#FBF6F6] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-dm font-semibold text-[#4C5C2D]">
                          {doc.category}
                        </span>
                        <Badge
                          tone={
                            doc.status === 'Verified'
                              ? 'primary'
                              : doc.status === 'Pending Review'
                                ? 'dashed'
                                : 'solid'
                          }
                        >
                          {doc.status}
                        </Badge>
                      </div>
                      <p className="text-xs font-dm text-[#4C5C2D]/78">
                        {doc.document_title ? `Linked: ${doc.document_title}` : 'Not uploaded in Vault'}
                      </p>
                      <p className="text-[11px] font-dm text-[#4C5C2D]/65">{doc.detail}</p>
                    </div>
                  ))}
                </div>

                {ev.required_docs_status.some((d) => d.status !== 'Verified') && (
                  <div className="rounded-lg bg-[#6A7E3F]/[0.06] border border-[#6A7E3F]/20 p-3 flex items-start gap-2.5 text-xs font-dm text-[#4C5C2D]">
                    <AlertCircle className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
                    <div>
                      Upload missing Indian documents or verify pending records in{' '}
                      <Link to="/vault" className="font-semibold underline text-[#4C5C2D]">
                        Document Vault
                      </Link>{' '}
                      before filing on {sch.portal_name}.
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
