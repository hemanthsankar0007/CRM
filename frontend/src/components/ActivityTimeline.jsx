import { Activity, CheckCircle2, Mail, MessageCircle, Notebook, RefreshCw } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';

const icons = {
  Call: MessageCircle,
  Email: Mail,
  'Stage Change': RefreshCw,
  'Task Completed': CheckCircle2,
  Note: Notebook,
};

const toneClass = {
  Call: 'text-sky-700 bg-sky-100/70',
  Email: 'text-blue-700 bg-blue-100/70',
  'Stage Change': 'text-amber-700 bg-amber-100/70',
  'Task Completed': 'text-emerald-700 bg-emerald-100/70',
  Note: 'text-slate-700 bg-slate-100/80',
};

export default function ActivityTimeline({ items, resolveProspectName, resolveUserName }) {
  if (!items.length) {
    return <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>No activity recorded yet.</p>;
  }

  return (
    <div className="timeline-rail space-y-4 pl-8">
      {items.map((activity) => {
        const Icon = icons[activity.type] || Activity;
        const activityTone = toneClass[activity.type] || toneClass.Note;
        return (
          <article key={activity.id} className="animate-row-in relative rounded-2xl px-1 py-1">
            <div className="flex items-start gap-3">
              <span
                className={`absolute -left-[0.05rem] mt-1.5 inline-flex h-7 w-7 items-center justify-center rounded-xl ${activityTone}`}
                style={{ border: '1px solid var(--card-border)' }}
              >
                <Icon size={14} />
              </span>

              <div className="min-w-0">
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {activity.message}
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  {resolveProspectName?.(activity.prospectId)} • {resolveUserName?.(activity.userId)}
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  {formatDateTime(activity.timestamp)}
                </p>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
