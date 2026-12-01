import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  FileCheck2,
  FolderLock,
  Scale,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Card, EmptyState, ErrorState, LoadingCards, Select, useToast } from '../components/ui';
import { api, formatTimestamp } from '../lib/api';
import type { AgentLog } from '../types';

const ACTION_TYPES = [
  'All',
  'Autopilot Scan',
  'Scholarship Investigated',
  'Eligibility Checked',
  'Documents Analyzed',
  'Application Prepared',
  'Deadline Monitored',
  'Task Completed',
];

function actionIcon(type: string) {
  switch (type) {
    case 'Autopilot Scan':
      return <Bot className="w-4 h-4" />;
    case 'Scholarship Investigated':
      return <Search className="w-4 h-4" />;
    case 'Eligibility Checked':
      return <Scale className="w-4 h-4" />;
    case 'Documents Analyzed':
      return <FolderLock className="w-4 h-4" />;
    case 'Application Prepared':
      return <FileCheck2 className="w-4 h-4" />;
    case 'Deadline Monitored':
      return <Clock className="w-4 h-4" />;
    default:
      return <CheckCircle2 className="w-4 h-4" />;
  }
}

export function ActivityPage() {
  const [logs, setLogs] = useState<AgentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionType, setActionType] = useState('All');
  const [status, setStatus] = useState('All');
  const { notify } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.getActivity({ action_type: actionType, status });
      setLogs(res.logs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to load activity log';
      setLoadError(msg);
      notify(msg, 'info');
    } finally {
      setLoading(false);
    }
  }, [actionType, status, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell
      title="Agent Activity Log"
      subtitle="Verified audit trail of system actions, eligibility evaluations, and Autopilot scans"
    >
      <div className="space-y-5">
        <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <Select
            label="Action Category"
            value={actionType}
            onChange={(e) => setActionType(e.target.value)}
            options={ACTION_TYPES.map((t) => ({ label: t, value: t }))}
          />
          <Select
            label="Execution Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { label: 'All Statuses', value: 'All' },
              { label: 'Completed', value: 'Completed' },
              { label: 'Needs Action', value: 'Needs Action' },
              { label: 'Flagged', value: 'Flagged' },
            ]}
          />
          <div className="lg:col-span-2 flex items-center justify-end">
            <span className="text-xs font-dm text-[#4C5C2D]/72 tabular-nums">
              Showing <strong className="text-[#4C5C2D]">{logs.length}</strong> recorded events
            </span>
          </div>
        </Card>

        {loading ? (
          <LoadingCards count={4} />
        ) : loadError ? (
          <ErrorState
            title="Unable to load Agent Activity Log"
            message={loadError}
            onRetry={load}
          />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No recorded activity matches those filters"
            description="Every Autopilot scan, profile update, document upload, and application action is logged here automatically."
          />
        ) : (
          <Card padding="md">
            <ol className="relative space-y-5 pl-7 before:content-[''] before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-[#6A7E3F]/25">
              {logs.map((log) => (
                <li key={log.id} className="relative">
                  <span className="absolute -left-7 top-0.5 w-7 h-7 rounded-lg bg-[#6A7E3F]/12 border border-[#6A7E3F]/28 text-[#6A7E3F] flex items-center justify-center">
                    {actionIcon(log.action_type)}
                  </span>

                  <div className="rounded-xl border border-[#6A7E3F]/18 bg-[#FBF6F6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#6A7E3F]/38 transition">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            log.execution_status === 'Completed'
                              ? 'primary'
                              : log.execution_status === 'Flagged'
                                ? 'solid'
                                : 'dashed'
                          }
                        >
                          {log.execution_status}
                        </Badge>
                        <span className="text-xs font-dm font-semibold text-[#6A7E3F]">
                          {log.action_type}
                        </span>
                        {log.scholarship_name && (
                          <span className="text-xs font-dm text-[#4C5C2D]/70">
                            · {log.scholarship_name}
                          </span>
                        )}
                      </div>

                      <h3 className="font-montserrat font-semibold text-sm text-[#4C5C2D]">
                        {log.action_title}
                      </h3>
                      <p className="text-xs font-dm text-[#4C5C2D]/78 leading-relaxed">
                        {log.detail}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <span className="text-xs font-dm text-[#4C5C2D]/65 tabular-nums">
                        {formatTimestamp(log.created_at)}
                      </span>
                      {log.scholarship_id && (
                        <Link
                          to={`/eligibility/${log.scholarship_id}`}
                          className="inline-flex items-center gap-1 text-xs font-dm font-semibold text-[#6A7E3F] hover:text-[#4C5C2D]"
                        >
                          Inspect
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
