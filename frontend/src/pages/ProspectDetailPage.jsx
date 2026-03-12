import { CalendarClock, Mail, PenSquare, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ActivityTimeline from '../components/ActivityTimeline';
import Badge from '../components/Badge';
import Card from '../components/Card';
import EmailComposerModal from '../components/EmailComposerModal';
import LockedFeatureBadge from '../components/LockedFeatureBadge';
import StarRatingInput from '../components/StarRatingInput';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { prospectSources } from '../utils/constants';
import { formatCurrencyINR, formatDate, formatDateTime, getDaysPastDue } from '../utils/formatters';
import { apiRequest } from '../utils/api';

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'organizations', label: 'Organizations' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'notes', label: 'Notes' },
];

const journeyTone = {
  New: 'default',
  Engaged: 'info',
  Qualified: 'warning',
  'Proposal Sent': 'info',
  Won: 'success',
  Lost: 'danger',
};

const leadTone = {
  Open: 'default',
  'Follow-Up Needed': 'warning',
  Waiting: 'info',
  Converted: 'success',
  Disqualified: 'danger',
};

export default function ProspectDetailPage() {
  usePageTitle('Contact Profile');
  const { id } = useParams();
  const { organization, token } = useAuth();
  const {
    prospects,
    users,
    organizations,
    opportunities,
    tasks,
    activities,
    updateProspect,
    addProspectNote,
    loading,
    error,
  } = useData();

  const [activeTab, setActiveTab] = useState('overview');
  const [noteInput, setNoteInput] = useState('');
  const [actionError, setActionError] = useState('');
  const [showEmail, setShowEmail] = useState(false);

  // Enroll in automation
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollRules, setEnrollRules] = useState([]);
  const [enrollRuleId, setEnrollRuleId] = useState('');
  const [enrollStep, setEnrollStep] = useState(0);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState('');

  const prospect = prospects.find((item) => item.id === id);

  const linkedOrganizations = useMemo(
    () => organizations.filter((item) => prospect?.organizationIds?.includes(item.id)),
    [organizations, prospect],
  );
  const linkedOpportunities = useMemo(
    () => opportunities.filter((item) => prospect?.opportunityIds?.includes(item.id)),
    [opportunities, prospect],
  );
  const linkedTasks = useMemo(
    () =>
      tasks
        .filter((item) => item.relatedProspect === id)
        .sort((first, second) => new Date(first.dueDate) - new Date(second.dueDate)),
    [tasks, id],
  );
  const timelineItems = useMemo(
    () =>
      activities
        .filter((item) => item.prospectId === id)
        .sort((first, second) => new Date(second.timestamp) - new Date(first.timestamp)),
    [activities, id],
  );
  const noteHistory = useMemo(
    () =>
      [...(prospect?.notes || [])].sort(
        (first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime(),
      ),
    [prospect],
  );

  const resolveOwnerName = (ownerId) => users.find((user) => user.id === ownerId)?.name || 'Unassigned';
  const currentUserId = users.find((item) => item.email?.toLowerCase() === organization?.adminEmail?.toLowerCase())?.id;

  if (!prospect) {
    return (
      <Card>
        <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>Customer not found.</p>
      </Card>
    );
  }

  const followUpOverdueDays = getDaysPastDue(prospect.followUpDueDate);
  const primaryOpportunity = linkedOpportunities[0] || null;
  const latestTimelineEvent = timelineItems[0] || null;

  const handleUpdateProspect = async (updates) => {
    setActionError('');
    try {
      await updateProspect(prospect.id, updates);
    } catch (updateError) {
      setActionError(updateError instanceof Error ? updateError.message : 'Could not update customer');
    }
  };

  const handleAddNote = async (event) => {
    event.preventDefault();
    if (!noteInput.trim()) {
      return;
    }
    setActionError('');
    try {
      await addProspectNote({
        prospectId: prospect.id,
        text: noteInput.trim(),
        authorId: currentUserId || users[0]?.id || '',
      });
      setNoteInput('');
    } catch (noteError) {
      setActionError(noteError instanceof Error ? noteError.message : 'Could not save note');
    }
  };

  const fullName = `${prospect.firstName} ${prospect.lastName}`.trim();

  return (
    <div className="space-y-5">
      {(actionError || error) && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {actionError || error}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.1fr,1.6fr]">
        <Card className="space-y-4">
          <Link to="/prospects" className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Back to Customers
          </Link>

          <div>
            <h2 className="text-[2rem] font-extrabold leading-tight tracking-tight" style={{ color: 'var(--ink)' }}>
              {fullName}
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--ink-muted)' }}>{prospect.email || '-'}</p>
            <p className="mt-0.5 text-sm" style={{ color: 'var(--ink-muted)' }}>
              {linkedOrganizations[0]?.organizationName || 'No linked company'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge tone={journeyTone[prospect.journeyStage] || 'default'}>{prospect.journeyStage}</Badge>
            <Badge tone={leadTone[prospect.leadState] || 'default'}>{prospect.leadState}</Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>Owner</p>
              <select
                className="field mt-1"
                value={prospect.ownerId || ''}
                onChange={(event) => handleUpdateProspect({ ownerId: event.target.value })}
                disabled={loading}
              >
                <option value="">Unassigned</option>
                {users.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} ({member.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>Phone</p>
              <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{prospect.phoneNumber || '-'}</p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                Lead Score
              </p>
              <StarRatingInput value={prospect.score || 0} onChange={(score) => handleUpdateProspect({ score })} size={15} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                Source
              </p>
              <select
                className="field"
                value={prospect.source || 'Other'}
                onChange={(event) => handleUpdateProspect({ source: event.target.value })}
                disabled={loading}
              >
                {prospectSources.map((source) => (
                  <option key={source}>{source}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => setShowEmail(true)}>
              <Mail size={14} /> Email
            </button>
            <Link to={`/tasks?customer=${prospect.id}`} className="btn-secondary inline-flex items-center">
              <CalendarClock size={14} /> Add Task
            </Link>
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                setEnrollError('');
                try {
                  const data = await apiRequest('/automations', { token });
                  const active = (Array.isArray(data) ? data : []).filter((r) => r.status === 'active');
                  setEnrollRules(active);
                  setEnrollRuleId(active[0]?.id || '');
                  setEnrollStep(0);
                } catch {
                  setEnrollRules([]);
                }
                setShowEnrollModal(true);
              }}
            >
              <Zap size={14} /> Enroll
            </button>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
              Activity Timeline
            </h3>
            <span className="badge-neutral">{timelineItems.length} events</span>
          </div>
          <ActivityTimeline
            items={timelineItems}
            resolveProspectName={() => fullName}
            resolveUserName={resolveOwnerName}
          />
        </Card>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                activeTab === tab.id ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>Job Role</p>
              <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--ink)' }}>{prospect.jobRole || '-'}</p>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>Follow-up Due</p>
              <div className="mt-1 flex items-center gap-2">
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{formatDate(prospect.followUpDueDate)}</p>
                {followUpOverdueDays > 0 ? <Badge tone="danger">{followUpOverdueDays}d overdue</Badge> : null}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'organizations' && (
          <div className="space-y-3">
            {linkedOrganizations.map((organizationItem) => (
              <article key={organizationItem.id} className="animate-row-in rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {organizationItem.organizationName}
                </p>
                <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  {organizationItem.industry || 'Industry not set'}
                </p>
              </article>
            ))}
            {!linkedOrganizations.length && <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>No linked organization.</p>}
          </div>
        )}

        {activeTab === 'opportunities' && (
          <div className="space-y-3">
            {linkedOpportunities.map((opportunity) => (
              <Link
                key={opportunity.id}
                to={`/opportunities?deal=${opportunity.id}&view=table`}
                className="animate-row-in block rounded-xl p-3 transition hover:-translate-y-[1px]"
                style={{ background: 'var(--bg-soft)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{opportunity.opportunityName}</p>
                    <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>{opportunity.stage} • Close {formatDate(opportunity.expectedCloseDate)}</p>
                  </div>
                  <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{formatCurrencyINR(opportunity.value)}</p>
                </div>
              </Link>
            ))}
            {!linkedOpportunities.length && <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>No linked opportunities.</p>}
          </div>
        )}

        {activeTab === 'tasks' && (
          <div className="space-y-3">
            {linkedTasks.map((task) => {
              const overdueDays = task.status !== 'Completed' ? getDaysPastDue(task.dueDate) : 0;
              const escalated = overdueDays > 2 || task.escalated;
              return (
                <article key={task.id} className="animate-row-in rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{task.taskTitle}</p>
                      <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                        Due {formatDate(task.dueDate)} • {task.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {overdueDays > 0 ? <Badge tone="danger">{overdueDays}d overdue</Badge> : null}
                      {escalated &&
                        (organization?.plan === 'Premium' ? (
                          <Badge tone="warning">Escalated</Badge>
                        ) : (
                          <LockedFeatureBadge message="Upgrade to unlock recurring task automation." />
                        ))}
                    </div>
                  </div>
                </article>
              );
            })}
            {!linkedTasks.length && <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>No linked tasks.</p>}
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="space-y-4">
            <form onSubmit={handleAddNote} className="rounded-xl p-3" style={{ background: 'var(--bg-soft)' }}>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                <PenSquare size={12} /> Add Note
              </label>
              <textarea
                className="field min-h-24"
                placeholder="Capture context or next step notes."
                value={noteInput}
                onChange={(event) => setNoteInput(event.target.value)}
              />
              <div className="mt-3 flex justify-end">
                <button type="submit" className="btn-primary" disabled={loading}>
                  Save Note
                </button>
              </div>
            </form>

            <div
              className="relative space-y-4 pl-6"
              style={{
                borderLeft: '1px dashed color-mix(in oklab, var(--ink-muted) 45%, transparent)',
              }}
            >
              {noteHistory.map((note) => (
                <article
                  key={note.id}
                  className="animate-row-in relative rounded-xl border p-3"
                  style={{
                    borderColor: 'color-mix(in oklab, var(--card-border) 80%, transparent)',
                    background:
                      'linear-gradient(180deg, color-mix(in oklab, var(--card) 88%, var(--bg-soft) 12%), color-mix(in oklab, var(--card) 96%, transparent 4%))',
                    boxShadow: '0 10px 25px -20px rgba(15, 23, 42, 0.55)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: -31,
                      top: 20,
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: 'var(--accent)',
                      boxShadow: '0 0 0 4px color-mix(in oklab, var(--accent-soft) 70%, transparent)',
                    }}
                  />
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--ink)' }}>{note.text}</p>
                  <p className="mt-2 text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                    {formatDateTime(note.createdAt)} | {resolveOwnerName(note.authorId)}
                  </p>
                </article>
              ))}
              {!noteHistory.length && <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>No notes yet.</p>}
            </div>
          </div>
        )}
      </Card>

      {showEmail ? (
        <EmailComposerModal
          onClose={() => setShowEmail(false)}
          defaultTo={prospect.email}
          relatedProspectId={prospect.id}
          relatedProspectName={fullName}
          aiContext={{
            customerName: fullName || prospect.email || 'Customer',
            dealStage: primaryOpportunity?.stage || prospect.journeyStage || 'Discussion',
            product:
              primaryOpportunity?.opportunityName
              || linkedOrganizations[0]?.organizationName
              || 'KlyroCRM solution',
            lastInteraction:
              latestTimelineEvent?.message
              || (latestTimelineEvent?.timestamp
                ? `Last interaction on ${formatDate(latestTimelineEvent.timestamp)}.`
                : 'No recent interaction logged.'),
            tone: 'professional',
          }}
        />
      ) : null}

      {/* ── Enroll in Automation modal ── */}
      {showEnrollModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowEnrollModal(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)' }}
        >
          <div
            className="modal-box"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, padding: '1.5rem', borderRadius: 16 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <Zap size={18} style={{ color: 'var(--accent)' }} />
              <h3 style={{ margin: 0, fontWeight: 700, fontSize: '1rem', color: 'var(--ink)' }}>Enroll in Automation</h3>
            </div>

            {enrollError && (
              <p style={{ color: '#ef4444', fontSize: '0.82rem', marginBottom: 10 }}>{enrollError}</p>
            )}

            {enrollRules.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.875rem' }}>
                No active automation rules found. Create and activate one first.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: 4 }}>
                    Automation Rule
                  </label>
                  <select
                    className="field"
                    value={enrollRuleId}
                    onChange={(e) => { setEnrollRuleId(e.target.value); setEnrollStep(0); }}
                    style={{ width: '100%' }}
                  >
                    {enrollRules.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>

                {(enrollRules.find((r) => r.id === enrollRuleId)?.steps || []).length > 1 && (
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: 4 }}>
                      Start from step
                    </label>
                    <select
                      className="field"
                      value={enrollStep}
                      onChange={(e) => setEnrollStep(Number(e.target.value))}
                      style={{ width: '100%' }}
                    >
                      {(enrollRules.find((r) => r.id === enrollRuleId)?.steps || []).map((s) => (
                        <option key={s.step_order} value={s.step_order}>
                          Step {s.step_order + 1}{s.step_order === 0 ? ' (send immediately)' : ` (after ${s.delay_value} ${s.delay_unit})`}
                          {s.subject ? ` — ${s.subject.slice(0, 40)}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20 }}>
              <button type="button" className="btn-secondary" onClick={() => setShowEnrollModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={enrolling || !enrollRuleId}
                onClick={async () => {
                  setEnrolling(true);
                  setEnrollError('');
                  try {
                    await apiRequest('/automations/enroll-customer', {
                      token,
                      method: 'POST',
                      body: { rule_id: enrollRuleId, customer_id: prospect.id, start_step: enrollStep },
                    });
                    setShowEnrollModal(false);
                  } catch (err) {
                    setEnrollError(err.message || 'Failed to enroll');
                  } finally {
                    setEnrolling(false);
                  }
                }}
              >
                <Zap size={13} /> {enrolling ? 'Enrolling…' : 'Enroll'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
