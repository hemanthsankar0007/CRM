import {
  Activity,
  CheckCircle2,
  Mail,
  MessageCircle,
  Notebook,
  RefreshCw,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { formatDate, formatDateTime } from '../utils/formatters';

// ── icon / color map ────────────────────────────────────────────────────────
const TYPE_META = {
  Email: {
    Icon: Mail,
    ring: 'bg-blue-50 text-blue-600',
    dot: 'bg-blue-400',
    label: 'Email sent',
  },
  Call: {
    Icon: MessageCircle,
    ring: 'bg-sky-50 text-sky-600',
    dot: 'bg-sky-400',
    label: 'Call logged',
  },
  'Stage Change': {
    Icon: RefreshCw,
    ring: 'bg-amber-50 text-amber-600',
    dot: 'bg-amber-400',
    label: 'Deal updated',
  },
  'Task Completed': {
    Icon: CheckCircle2,
    ring: 'bg-purple-50 text-purple-600',
    dot: 'bg-purple-400',
    label: 'Task done',
  },
  Note: {
    Icon: Notebook,
    ring: 'bg-slate-100 text-slate-600',
    dot: 'bg-slate-400',
    label: 'Note added',
  },
};

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'Email', label: 'Emails' },
  { key: 'Task Completed', label: 'Tasks' },
  { key: 'Note', label: 'Notes' },
  { key: 'Stage Change', label: 'Deals' },
];

function dayLabel(dateStr) {
  if (!dateStr) return 'Unknown date';
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return formatDate(dateStr);
}

export default function ActivitiesPage() {
  usePageTitle('Activities');
  const { activities, prospects, users, error } = useData();
  const [activeFilter, setActiveFilter] = useState('all');

  const resolveProspectName = (prospectId) => {
    const p = prospects.find((item) => item.id === prospectId);
    return p ? `${p.firstName} ${p.lastName}` : null;
  };
  const resolveUserName = (userId) =>
    users.find((u) => u.id === userId)?.name || null;

  const sorted = useMemo(
    () => [...activities].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
    [activities],
  );

  // Today stats
  const todayStr = new Date().toDateString();
  const todayStats = useMemo(() => {
    const today = activities.filter((a) => a.timestamp && new Date(a.timestamp).toDateString() === todayStr);
    return {
      emails: today.filter((a) => a.type === 'Email').length,
      tasksCompleted: today.filter((a) => a.type === 'Task Completed').length,
      dealsUpdated: today.filter((a) => a.type === 'Stage Change').length,
      total: today.length,
    };
  }, [activities, todayStr]);

  const filtered = useMemo(() => {
    if (activeFilter === 'all') return sorted;
    return sorted.filter((a) => a.type === activeFilter);
  }, [sorted, activeFilter]);

  // Group by calendar day
  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of filtered) {
      const key = item.timestamp ? new Date(item.timestamp).toDateString() : 'Unknown';
      if (!map.has(key)) map.set(key, { label: dayLabel(item.timestamp), items: [] });
      map.get(key).items.push(item);
    }
    return Array.from(map.values());
  }, [filtered]);

  return (
    <div className="crm-list-layout">
      {/* Filter Panel */}
      <div className="crm-filter-panel">
        <div className="crm-filter-header">Filter Activities by</div>
        <div className="crm-filter-section">
          <div className="crm-filter-section-body">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`crm-filter-item ${activeFilter === tab.key ? 'crm-filter-item-active' : ''}`}
                onClick={() => setActiveFilter(tab.key)}
              >
                <span className="crm-filter-item-dot" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Timeline content */}
      <div className="crm-list-content" style={{ padding: 16 }}>
        {error && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {error}
          </p>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>
              Activity Feed
            </h1>
            <p className="mt-0.5 text-sm" style={{ color: 'var(--ink-muted)' }}>
              Everything happening across customers, deals, and tasks.
            </p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-xs font-semibold"
            style={{ background: 'var(--bg-soft)', color: 'var(--ink-muted)', border: '1px solid var(--card-border)' }}
          >
            {filtered.length} events
          </span>
        </div>

        {/* Today's stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mt-6">
          {[
            { label: 'Emails Sent', value: todayStats.emails, color: '#3b82f6' },
            { label: 'Tasks Done', value: todayStats.tasksCompleted, color: '#8b5cf6' },
            { label: 'Deals Updated', value: todayStats.dealsUpdated, color: '#f59e0b' },
            { label: 'All Events', value: todayStats.total, color: 'var(--ink-muted)' },
          ].map(({ label, value, color }) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 rounded-xl px-4 py-3"
              style={{ background: 'var(--bg-soft)', border: '1px solid var(--card-border)' }}
            >
              <span className="text-[1.4rem] font-extrabold leading-none" style={{ color: value > 0 ? color : 'var(--ink-muted)' }}>
                {value}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                {label} today
              </span>
            </div>
          ))}
        </div>

        {/* Timeline */}
        <div className="mt-6">
          {!grouped.length ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
              <Activity size={28} className="mx-auto mb-3 text-slate-300" />
              <p className="font-semibold text-slate-500">No activity yet</p>
              <p className="mt-1 text-sm text-slate-400">Events will appear here as your team works.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {grouped.map((group) => (
                <section key={group.label}>
                  {/* Day separator */}
                  <div className="mb-4 flex items-center gap-3">
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                      {group.label}
                    </span>
                    <div className="h-px flex-1 bg-slate-100" />
                  </div>

                  {/* Events */}
                  <div className="relative space-y-1 pl-9">
                    {/* vertical rail */}
                    <div className="absolute left-[13px] top-2 bottom-2 w-px bg-slate-100" />

                    {group.items.map((activity) => {
                      const meta = TYPE_META[activity.type] || {
                        Icon: Activity,
                        ring: 'bg-slate-100 text-slate-500',
                        dot: 'bg-slate-300',
                        label: activity.type || 'Event',
                      };
                      const { Icon } = meta;
                      const prospectName = resolveProspectName(activity.prospectId);
                      const userName = resolveUserName(activity.userId);

                      return (
                        <article
                          key={activity.id}
                          className="group relative rounded-xl border border-transparent px-4 py-3 transition hover:border-slate-200 hover:bg-slate-50/70"
                        >
                          {/* icon on rail */}
                          <span
                            className={`absolute -left-9 top-3 flex h-7 w-7 items-center justify-center rounded-xl border border-white shadow-sm ${meta.ring}`}
                          >
                            <Icon size={13} />
                          </span>

                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800">
                                {activity.message || meta.label}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {[prospectName, userName ? `by ${userName}` : null]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
                            </div>
                            <time className="shrink-0 text-xs text-slate-400">
                              {formatDateTime(activity.timestamp)}
                            </time>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
