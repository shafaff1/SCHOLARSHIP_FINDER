import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  Bot,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileCheck2,
  FolderLock,
  IndianRupee,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingDashboard,
  ProgressBar,
  ScholarshipCard,
  StatCard,
  StatusIndicator,
  useToast,
} from '../components/ui';
import { api, formatCurrency, formatShortDate, formatTimestamp } from '../lib/api';
import type { DashboardData } from '../types';

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [scanning, setScanning] = useState(false);
  const { notify } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await api.getDashboard();
      setData(res);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load dashboard';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await api.runAutopilotScan();
      notify(`Autopilot scanned ${res.scanned_count} Indian schemes (${res.eligible_matches} eligible/potential).`);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Scan failed', 'info');
    } finally {
      setScanning(false);
    }
  };

  const handleToggleSave = async (id: string) => {
    try {
      const res = await api.toggleSaveScholarship(id);
      notify(res.saved ? 'Scheme saved to shortlist.' : 'Removed from shortlist.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to update shortlist', 'info');
    }
  };

  const handleTrackApp = async (id: string) => {
    try {
      await api.createApplication(id);
      notify('Application checklist prepared for manual portal submission.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not prepare checklist', 'info');
    }
  };

  const totalEvaluated = data ? Math.max(data.stats.discovered, 1) : 1;

  return (
    <AppShell
      title={data ? `Welcome back, ${data.profile.full_name.split(' ')[0]}` : 'Command Center'}
      subtitle={
        data
          ? `${data.profile.college || 'Indian Institution'} · ${data.profile.degree_level || 'Degree'} ${data.profile.course || ''} · Income ${formatCurrency(data.profile.family_income_inr)}`
          : 'Loading Indian scholarship intelligence...'
      }
      autopilotActive={data?.autopilot.active ?? true}
      studentName={data?.profile.full_name}
      actions={
        <>
          <Link to="/discover">
            <Button variant="secondary" size="sm" icon={<Compass className="w-3.5 h-3.5" />}>
              Discover India
            </Button>
          </Link>
          <Button
            variant="primary"
            size="sm"
            loading={scanning}
            onClick={handleRunScan}
          >
            Run Autopilot Scan
          </Button>
        </>
      }
    >
      {loading ? (
        <LoadingDashboard />
      ) : loadError || !data ? (
        <ErrorState
          title="Unable to load Command Center"
          message={loadError || 'Dashboard metrics could not be loaded from Supabase.'}
          onRetry={load}
        />
      ) : (
        <div className="space-y-6">
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Indian Schemes Tracked"
              value={data.stats.discovered}
              subtext="NSP, State SSP, AICTE, CSR & NGOs"
              icon={<Compass className="w-4 h-4" />}
            />
            <StatCard
              label="Eligible / Potential"
              value={data.stats.eligible + data.stats.potentially_eligible}
              subtext={`${data.stats.eligible} eligible · ${data.stats.potentially_eligible} potentially eligible`}
              icon={<Award className="w-4 h-4" />}
              tone="tinted"
            />
            <StatCard
              label="Checklists Prepared"
              value={data.stats.applications_in_progress}
              subtext="Portal-ready manual workflows"
              icon={<FileCheck2 className="w-4 h-4" />}
            />
            <StatCard
              label="Potential Annual Aid"
              value={formatCurrency(data.stats.total_potential_funding)}
              subtext="Across matched Indian schemes"
              icon={<IndianRupee className="w-4 h-4" />}
              tone="tinted"
            />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="md" className="lg:col-span-5 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                    Eligibility & Certificate Readiness
                  </h2>
                  <p className="text-xs font-dm text-[#4C5C2D]/68 mt-0.5">
                    {data.profile.state || 'State unset'} · {data.profile.community_category || 'Category unset'} · 12th{' '}
                    {data.profile.marks_12th !== null ? `${data.profile.marks_12th}%` : '—'}
                  </p>
                </div>
                <Link to="/profile" className="text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D]">
                  Edit Profile
                </Link>
              </div>

              <div className="space-y-3.5">
                <ProgressBar
                  value={Math.round((data.stats.eligible / totalEvaluated) * 100)}
                  label={`Eligible (${data.stats.eligible} of ${data.stats.discovered} schemes)`}
                />
                <ProgressBar
                  value={Math.round((data.stats.potentially_eligible / totalEvaluated) * 100)}
                  label={`Potentially eligible (${data.stats.potentially_eligible} awaiting certificates)`}
                  tone="deep"
                />
                <ProgressBar
                  value={data.document_readiness.readiness_percentage}
                  label={`Certificate Vault Verified (${data.document_readiness.verified}/${data.document_readiness.total} docs)`}
                />
              </div>

              <div className="pt-3 border-t border-[#6A7E3F]/14 flex items-center justify-between text-xs font-dm">
                <span className="inline-flex items-center gap-1.5 text-[#4C5C2D]/78">
                  <FolderLock className="w-3.5 h-3.5 text-[#6A7E3F]" />
                  {data.document_readiness.pending} document(s) pending review
                </span>
                <Link to="/vault" className="font-semibold text-[#6A7E3F] hover:text-[#4C5C2D] inline-flex items-center gap-1">
                  Open Vault <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </Card>

            <Card padding="md" className="lg:col-span-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Portal Application Trackers
                </h2>
                <Link to="/applications" className="text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D]">
                  Manage All
                </Link>
              </div>

              {data.applications.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#6A7E3F]/30 bg-[#6A7E3F]/[0.03] p-4 text-xs font-dm text-[#4C5C2D]/75 space-y-2">
                  <p>No application checklists started yet.</p>
                  <Link
                    to="/discover"
                    className="inline-flex items-center gap-1 font-semibold text-[#6A7E3F] hover:text-[#4C5C2D]"
                  >
                    Browse eligible schemes <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.applications.slice(0, 3).map((app) => (
                    <Link
                      key={app.id}
                      to="/applications"
                      className="block rounded-lg border border-[#6A7E3F]/18 bg-[#6A7E3F]/[0.03] p-3 hover:border-[#6A7E3F]/40 transition"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-montserrat font-semibold text-[#4C5C2D] truncate">
                          {app.scholarship_name}
                        </span>
                        <Badge tone="primary">{app.progress}%</Badge>
                      </div>
                      <p className="text-[11px] font-dm text-[#6A7E3F] mb-1.5 truncate">
                        {app.portal_name}
                      </p>
                      <ProgressBar value={app.progress} showValue={false} height="h-1.5" />
                      <p className="text-[11px] font-dm text-[#4C5C2D]/70 mt-1.5 truncate">
                        Next: {app.next_action}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            <Card tone="tinted" padding="md" className="lg:col-span-3 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                    Priority Alerts
                  </h2>
                  <StatusIndicator
                    active={data.autopilot.active}
                    pulse={data.autopilot.active}
                    label={data.autopilot.active ? 'Active' : 'Paused'}
                  />
                </div>

                <div className="space-y-2.5">
                  {data.alerts.length === 0 ? (
                    <div className="rounded-lg border border-[#6A7E3F]/20 bg-[#FBF6F6] p-3 text-xs font-dm text-[#4C5C2D]/75 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#6A7E3F] shrink-0" />
                      All active Indian scheme deadlines are on track.
                    </div>
                  ) : (
                    data.alerts.map((al) => (
                      <Link
                        key={al.id}
                        to={al.link}
                        className="block rounded-lg border border-[#6A7E3F]/24 bg-[#FBF6F6] p-3 hover:border-[#4C5C2D]/45 transition"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-[#6A7E3F] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-dm font-semibold text-[#4C5C2D]">
                              {al.title}
                            </p>
                            <p className="text-[11px] font-dm text-[#4C5C2D]/70 mt-0.5 leading-snug">
                              {al.detail}
                            </p>
                          </div>
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              </div>

              <Link to="/autopilot" className="block pt-2 border-t border-[#6A7E3F]/16">
                <div className="flex items-center justify-between text-xs font-dm font-semibold text-[#4C5C2D] hover:text-[#6A7E3F]">
                  <span className="inline-flex items-center gap-1.5">
                    <Bot className="w-4 h-4 text-[#6A7E3F]" />
                    {data.autopilot.pending_tasks} task(s) awaiting approval
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            </Card>
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-montserrat font-semibold text-lg text-[#4C5C2D]">
                    Recommended Indian Scholarships
                  </h2>
                  <p className="text-xs font-dm text-[#4C5C2D]/68">
                    Verified official Central, State, CSR, and NGO opportunities in ₹
                  </p>
                </div>
                <Link to="/discover">
                  <Button variant="ghost" size="sm">
                    View all
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </div>

              {data.recommended.length === 0 ? (
                <Card tone="tinted" padding="lg" className="text-center space-y-3">
                  <p className="text-sm font-dm text-[#4C5C2D]">
                    No eligible matches yet under your current profile settings.
                  </p>
                  <div className="flex justify-center gap-2">
                    <Link to="/discover">
                      <Button variant="secondary" size="sm">Browse All Indian Schemes</Button>
                    </Link>
                    <Link to="/profile">
                      <Button variant="primary" size="sm">Update Profile</Button>
                    </Link>
                  </div>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.recommended.map((sch) => (
                    <ScholarshipCard
                      key={sch.id}
                      scholarship={sch}
                      onToggleSave={handleToggleSave}
                      onTrackApplication={handleTrackApp}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="xl:col-span-4 space-y-5">
              <Card padding="md" className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#6A7E3F]" />
                    Upcoming Indian Portal Deadlines
                  </h2>
                  <Link to="/discover?sort=deadline" className="text-xs font-dm font-semibold text-[#6A7E3F]">
                    All
                  </Link>
                </div>
                {data.upcoming_deadlines.length === 0 ? (
                  <p className="text-xs font-dm text-[#4C5C2D]/68">
                    Complete eligibility matching in Discovery to track upcoming portal deadlines.
                  </p>
                ) : (
                  <div className="divide-y divide-[#6A7E3F]/14">
                    {data.upcoming_deadlines.map((item) => (
                      <Link
                        key={item.id}
                        to={`/eligibility/${item.id}`}
                        className="py-2.5 flex items-center justify-between gap-3 hover:bg-[#6A7E3F]/[0.04] -mx-2 px-2 rounded-lg transition"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-dm font-semibold text-[#4C5C2D] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] font-dm text-[#4C5C2D]/68 truncate">
                            {formatShortDate(item.deadline)} · {item.award_display}
                          </p>
                        </div>
                        <Badge tone={item.days_until_deadline <= 20 ? 'solid' : 'subtle'}>
                          {item.days_until_deadline}d left
                        </Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <Card padding="md" className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#6A7E3F]" />
                    Recent Agent Activity
                  </h2>
                  <Link to="/activity" className="text-xs font-dm font-semibold text-[#6A7E3F]">
                    Full Log
                  </Link>
                </div>
                <div className="space-y-3">
                  {data.recent_activity.slice(0, 4).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg bg-[#6A7E3F]/[0.04] border border-[#6A7E3F]/16 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-dm font-semibold text-[#6A7E3F]">
                          {log.action_type}
                        </span>
                        <span className="text-[10px] font-dm text-[#4C5C2D]/60 tabular-nums">
                          {formatTimestamp(log.created_at)}
                        </span>
                      </div>
                      <p className="text-xs font-dm font-medium text-[#4C5C2D]">
                        {log.action_title}
                      </p>
                      <p className="text-[11px] font-dm text-[#4C5C2D]/70 line-clamp-2">
                        {log.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
