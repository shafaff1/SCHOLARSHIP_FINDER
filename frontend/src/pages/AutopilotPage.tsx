import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  Compass,
  FileCheck2,
  FolderLock,
  Pause,
  Play,
  RefreshCw,
  Scale,
  X,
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
  LoadingDashboard,
  Select,
  StatusIndicator,
  useToast,
} from '../components/ui';
import { api, formatTimestamp } from '../lib/api';
import type { AgentLog, AgentTask, AutopilotConfig } from '../types';

export function AutopilotPage() {
  const [config, setConfig] = useState<AutopilotConfig | null>(null);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [logs, setLogs] = useState<AgentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [taskTab, setTaskTab] = useState<'awaiting_approval' | 'completed'>('awaiting_approval');
  const { notify } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await api.getAutopilot();
      setConfig(res.config);
      setTasks(res.tasks);
      setLogs(res.logs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load Autopilot state';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleActive = async () => {
    if (!config) return;
    const nextActive = !config.active;
    try {
      const res = await api.updateAutopilot({ active: nextActive });
      setConfig(res.config);
      setLogs(res.logs);
      notify(nextActive ? 'India Autopilot activated.' : 'India Autopilot paused.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to toggle agent', 'info');
    }
  };

  const handleSavePrefs = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const res = await api.updateAutopilot(config);
      setConfig(res.config);
      setLogs(res.logs);
      notify('Autopilot targeting preferences saved.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to save preferences', 'info');
    } finally {
      setSaving(false);
    }
  };

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await api.runAutopilotScan();
      notify(
        `Scanned ${res.scanned_count} Indian schemes: ${res.eligible_matches} eligible/potential, ${res.tasks_created} new task(s).`
      );
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Autopilot scan failed', 'info');
    } finally {
      setScanning(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await api.approveTask(id);
      notify('Task approved and prepared cleanly.');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to execute task', 'info');
    }
  };

  const handleDismiss = async (id: string) => {
    try {
      await api.dismissTask(id);
      notify('Task dismissed from queue.', 'info');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to dismiss task', 'info');
    }
  };

  const toggleDegree = (deg: string) => {
    if (!config) return;
    const exists = config.target_degrees.includes(deg);
    const next = exists
      ? config.target_degrees.filter((d) => d !== deg)
      : [...config.target_degrees, deg];
    setConfig({ ...config, target_degrees: next });
  };

  const awaitingTasks = tasks.filter((t) => t.status === 'awaiting_approval');
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const shownTasks = taskTab === 'awaiting_approval' ? awaitingTasks : completedTasks;

  const capabilityModules = config
    ? [
        {
          key: 'auto_discovery' as const,
          label: 'Indian Portal Discovery',
          desc: 'Monitors NSP, State SSP, AICTE, UGC, CSR, and NGO scholarship feeds.',
          icon: <Compass className="w-4 h-4" />,
          enabled: config.auto_discovery,
        },
        {
          key: 'auto_eligibility' as const,
          label: 'Indian Eligibility Rules',
          desc: 'Checks state domicile, ₹ income ceiling, marks, and community rules.',
          icon: <Scale className="w-4 h-4" />,
          enabled: config.auto_eligibility,
        },
        {
          key: 'auto_doc_check' as const,
          label: 'Certificate Vault Audit',
          desc: 'Verifies Income, Community, Bonafide, Marksheets & Bank DBT readiness.',
          icon: <FolderLock className="w-4 h-4" />,
          enabled: config.auto_doc_check,
        },
        {
          key: 'auto_prepare_checklist' as const,
          label: 'Portal Checklist Prep',
          desc: 'Prepares manual submission checklists; never auto-submits without you.',
          icon: <FileCheck2 className="w-4 h-4" />,
          enabled: config.auto_prepare_checklist,
        },
      ]
    : [];

  return (
    <AppShell
      title="India Autopilot Control Center"
      subtitle="Autonomous Indian scholarship monitoring, eligibility verification, and human-approved checklist preparation"
      autopilotActive={config?.active ?? true}
      actions={
        config && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleToggleActive}
              icon={config.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            >
              {config.active ? 'Pause Agent' : 'Activate Agent'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={scanning}
              onClick={handleRunScan}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Run Autonomous Scan
            </Button>
          </div>
        )
      }
    >
      {loading ? (
        <LoadingDashboard />
      ) : loadError || !config ? (
        <ErrorState
          title="Unable to load Autopilot Control Center"
          message={loadError || 'Autopilot configuration could not be loaded.'}
          onRetry={load}
        />
      ) : (
        <div className="space-y-6">
          <Card tone="tinted" padding="lg" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#4C5C2D] text-[#FBF6F6] flex items-center justify-center">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <StatusIndicator
                    active={config.active}
                    pulse={config.active}
                    label={
                      config.active
                        ? 'Indian Scheme Monitor Active'
                        : 'Indian Scheme Monitor Paused'
                    }
                  />
                  <h2 className="font-montserrat font-bold text-lg text-[#4C5C2D]">
                    ScholarFind Autonomous Operations (India)
                  </h2>
                </div>
              </div>
              <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/78 leading-relaxed">
                Continuously audits Central Government, State Government, CSR, and Trust schemes
                against your Indian student profile, preparing manual portal packets for your approval.
              </p>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/20 p-3">
                <span className="text-[11px] font-dm text-[#4C5C2D]/65">Awaiting Approval</span>
                <p className="text-xl font-dm font-bold text-[#4C5C2D] tabular-nums mt-0.5">
                  {awaitingTasks.length}
                </p>
              </div>
              <div className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/20 p-3">
                <span className="text-[11px] font-dm text-[#4C5C2D]/65">Tasks Completed</span>
                <p className="text-xl font-dm font-bold text-[#6A7E3F] tabular-nums mt-0.5">
                  {completedTasks.length}
                </p>
              </div>
              <div className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/20 p-3">
                <span className="text-[11px] font-dm text-[#4C5C2D]/65">Last Scan</span>
                <p className="text-xs font-dm font-semibold text-[#4C5C2D] mt-1">
                  {formatTimestamp(config.last_scan_at)}
                </p>
              </div>
              <div className="rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/20 p-3">
                <span className="text-[11px] font-dm text-[#4C5C2D]/65">Next Scheduled</span>
                <p className="text-xs font-dm font-semibold text-[#6A7E3F] mt-1 inline-flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                  {config.active ? formatTimestamp(config.next_scan_at) : 'Paused'}
                </p>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="md" className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                    Autonomous Modules
                  </h3>
                  <p className="text-xs font-dm text-[#4C5C2D]/68">
                    Toggle individual verification subsystems
                  </p>
                </div>
                <Badge tone="primary">{config.scan_cadence}</Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {capabilityModules.map((mod) => (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => setConfig({ ...config, [mod.key]: !mod.enabled })}
                    className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                      mod.enabled
                        ? 'bg-[#6A7E3F]/[0.07] border-[#6A7E3F]/38'
                        : 'bg-[#FBF6F6] border-[#6A7E3F]/18 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/24 flex items-center justify-center text-[#6A7E3F]">
                        {mod.icon}
                      </div>
                      <Badge tone={mod.enabled ? 'primary' : 'outline'}>
                        {mod.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                    <p className="font-montserrat font-semibold text-xs sm:text-sm text-[#4C5C2D]">
                      {mod.label}
                    </p>
                    <p className="text-xs font-dm text-[#4C5C2D]/70 mt-1 leading-snug">
                      {mod.desc}
                    </p>
                  </button>
                ))}
              </div>
            </Card>

            <Card padding="md" className="lg:col-span-5 space-y-4">
              <div>
                <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Indian Scheme Targeting Preferences
                </h3>
                <p className="text-xs font-dm text-[#4C5C2D]/68">
                  Filters applied during autonomous sweeps
                </p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <span className="block text-xs font-dm font-semibold text-[#4C5C2D] mb-1.5">
                    Target Indian Degree Levels
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {['UG', 'PG', 'Diploma', 'ITI'].map((deg) => {
                      const active = config.target_degrees.includes(deg);
                      return (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => toggleDegree(deg)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-dm font-medium border transition cursor-pointer ${
                            active
                              ? 'bg-[#6A7E3F] text-[#FBF6F6] border-[#6A7E3F]'
                              : 'bg-[#FBF6F6] text-[#4C5C2D] border-[#6A7E3F]/25'
                          }`}
                        >
                          {deg}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Minimum Award (₹ INR)"
                    type="number"
                    value={config.min_award}
                    onChange={(e) =>
                      setConfig({ ...config, min_award: Number(e.target.value) || 0 })
                    }
                  />
                  <Input
                    label="Deadline Alert Window (Days)"
                    type="number"
                    value={config.deadline_alert_days}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        deadline_alert_days: Number(e.target.value) || 14,
                      })
                    }
                  />
                </div>

                <Select
                  label="Scan Cadence"
                  value={config.scan_cadence}
                  onChange={(e) => setConfig({ ...config, scan_cadence: e.target.value })}
                  options={[
                    { label: 'Real-time', value: 'Real-time' },
                    { label: 'Every 6 hours', value: 'Every 6 hours' },
                    { label: 'Daily', value: 'Daily' },
                  ]}
                />

                <Button
                  variant="deep"
                  size="sm"
                  className="w-full"
                  loading={saving}
                  onClick={handleSavePrefs}
                >
                  Save Agent Parameters
                </Button>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="md" className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                  Autonomous Task Queue
                </h3>
                <div className="flex items-center gap-1.5 rounded-lg bg-[#6A7E3F]/[0.08] p-1">
                  <button
                    type="button"
                    onClick={() => setTaskTab('awaiting_approval')}
                    className={`px-3 py-1 rounded-md text-xs font-dm font-semibold transition cursor-pointer ${
                      taskTab === 'awaiting_approval'
                        ? 'bg-[#6A7E3F] text-[#FBF6F6]'
                        : 'text-[#4C5C2D]/78 hover:text-[#4C5C2D]'
                    }`}
                  >
                    Awaiting Approval ({awaitingTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskTab('completed')}
                    className={`px-3 py-1 rounded-md text-xs font-dm font-semibold transition cursor-pointer ${
                      taskTab === 'completed'
                        ? 'bg-[#6A7E3F] text-[#FBF6F6]'
                        : 'text-[#4C5C2D]/78 hover:text-[#4C5C2D]'
                    }`}
                  >
                    Completed ({completedTasks.length})
                  </button>
                </div>
              </div>

              {shownTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="w-5 h-5" />}
                  title={
                    taskTab === 'awaiting_approval'
                      ? 'No pending approvals'
                      : 'No completed agent tasks yet'
                  }
                  description="Run an autonomous scan to detect eligible Indian schemes and certificate actions."
                />
              ) : (
                <div className="space-y-3">
                  {shownTasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-[#6A7E3F]/22 bg-[#FBF6F6] p-4 space-y-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={task.status === 'completed' ? 'primary' : 'dashed'}>
                            {task.task_type}
                          </Badge>
                          <span className="text-[11px] font-dm text-[#4C5C2D]/62 tabular-nums">
                            {formatTimestamp(task.created_at)}
                          </span>
                        </div>
                        <h4 className="font-montserrat font-semibold text-sm text-[#4C5C2D]">
                          {task.title}
                        </h4>
                        <p className="text-xs font-dm text-[#4C5C2D]/75 leading-relaxed">
                          {task.description}
                        </p>
                      </div>

                      {task.status === 'awaiting_approval' ? (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#6A7E3F]/14">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDismiss(task.id)}
                            icon={<X className="w-3.5 h-3.5" />}
                          >
                            Dismiss
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleApprove(task.id)}
                            icon={<Check className="w-3.5 h-3.5" />}
                          >
                            Approve & Execute
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-xs font-dm text-[#6A7E3F] pt-2 border-t border-[#6A7E3F]/14">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Executed cleanly
                          </span>
                          <span className="text-[#4C5C2D]/60 tabular-nums">
                            {formatTimestamp(task.resolved_at)}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padding="md" className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#6A7E3F]" />
                  Execution History
                </h3>
                <Link to="/activity" className="text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D]">
                  Open Full Log
                </Link>
              </div>

              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {logs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-[#6A7E3F]/18 bg-[#6A7E3F]/[0.03] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        tone={
                          log.execution_status === 'Completed'
                            ? 'primary'
                            : log.execution_status === 'Flagged'
                              ? 'solid'
                              : 'dashed'
                        }
                      >
                        {log.action_type}
                      </Badge>
                      <span className="text-[11px] font-dm text-[#4C5C2D]/60 tabular-nums">
                        {formatTimestamp(log.created_at)}
                      </span>
                    </div>
                    <p className="text-xs font-dm font-semibold text-[#4C5C2D] pt-0.5">
                      {log.action_title}
                    </p>
                    <p className="text-[11px] font-dm text-[#4C5C2D]/72 leading-snug">
                      {log.detail}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
