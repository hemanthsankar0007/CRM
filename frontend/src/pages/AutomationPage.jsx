import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  HandshakeIcon,
  Lock,
  Mail,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import LockedFeatureBadge from '../components/LockedFeatureBadge';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { apiRequest } from '../utils/api';

// ─── Constants ────────────────────────────────────────────────────────────────

const TRIGGERS = [
  { value: 'manual',             label: 'Manual',          sub: 'Enroll customers yourself',     Icon: UserPlus },
  { value: 'customer_created',   label: 'Customer Created', sub: 'Fires when a lead is added',   Icon: Users },
  { value: 'customer_stage_changed', label: 'Lead Stage Changed', sub: 'Fires when lead stage/state changes', Icon: Users },
  { value: 'deal_stage_changed', label: 'Deal Stage',       sub: 'Fires on pipeline move',       Icon: HandshakeIcon },
  { value: 'deal_won',           label: 'Deal Won',         sub: 'Fires when a deal is closed won', Icon: HandshakeIcon },
  { value: 'deal_lost',          label: 'Deal Lost',        sub: 'Fires when a deal is closed lost', Icon: HandshakeIcon },
  { value: 'task_completed',     label: 'Task Done',        sub: 'Fires when task is completed', Icon: CheckSquare },
];

const DELAY_UNITS = ['minutes', 'hours', 'days'];

const CONDITION_FIELDS = [
  { value: 'deal_value',      label: 'Deal Value' },
  { value: 'deal_stage',      label: 'Deal Stage' },
  { value: 'deal_status',     label: 'Deal Status' },
  { value: 'customer_status', label: 'Customer Status' },
  { value: 'customer_journey_stage', label: 'Lead Journey Stage' },
  { value: 'customer_lead_state', label: 'Lead State' },
  { value: 'company',         label: 'Company' },
];

const CONDITION_OPERATORS = {
  deal_value:      [{ value: 'gt', label: '>' }, { value: 'lt', label: '<' }, { value: 'eq', label: '=' }],
  deal_stage:      [{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }],
  deal_status:     [{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }],
  customer_status: [{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }],
  customer_journey_stage: [{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }],
  customer_lead_state: [{ value: 'eq', label: 'is' }, { value: 'ne', label: 'is not' }],
  company:         [{ value: 'eq', label: 'equals' }, { value: 'contains', label: 'contains' }],
};

const CONDITION_VALUE_PRESETS = {
  deal_stage: ['discovery', 'discussion', 'proposal', 'negotiation', 'closed_won', 'closed_lost'],
  deal_status: ['open', 'won', 'lost'],
  customer_status: ['new', 'engaged', 'qualified', 'proposal_sent', 'won', 'lost'],
  customer_journey_stage: ['new', 'engaged', 'qualified', 'proposal_sent', 'won', 'lost'],
  customer_lead_state: ['open', 'follow_up_needed', 'waiting', 'converted', 'disqualified'],
};

const STATUS_META = {
  active: { label: 'Active',  color: '#10b981', bg: 'rgba(16,185,129,0.12)', dot: '#10b981' },
  paused: { label: 'Paused',  color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', dot: '#f59e0b' },
  draft:  { label: 'Draft',   color: '#94a3b8', bg: 'rgba(148,163,184,0.1)', dot: '#94a3b8' },
};

const EMPTY_STEP = (order) => ({
  step_order: order,
  delay_value: order === 0 ? 0 : 3,
  delay_unit: 'days',
  subject: '',
  body: '',
});

const EMPTY_CONDITION = { field: 'deal_value', operator: 'gt', value: '' };

const EMPTY_SAFETY = {
  stop_if_reply: false,
  stop_if_deal_closed: true,
  stop_if_bounce: true,
  max_emails: '',
};

const EMPTY_FORM = {
  name: '',
  trigger: 'manual',
  sender_user_id: '',
  steps: [EMPTY_STEP(0)],
  conditions: [],
  safety: EMPTY_SAFETY,
};

// ─── AutomationPage ───────────────────────────────────────────────────────────

export default function AutomationPage() {
  const { token, user, organization } = useAuth();
  const { prospects, oauthStatus } = useData();

  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [showConditions, setShowConditions] = useState(false);
  const [showSafety, setShowSafety] = useState(false);

  const [enrollRule, setEnrollRule] = useState(null);
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollSelected, setEnrollSelected] = useState([]);
  const [enrollStartStep, setEnrollStartStep] = useState(0);
  const [enrolling, setEnrolling] = useState(false);

  const [aiSeqLoading, setAiSeqLoading] = useState(false);
  const [aiStepLoading, setAiStepLoading] = useState(null);
  const [aiGoal, setAiGoal] = useState('');
  const [showAiGoal, setShowAiGoal] = useState(false);
  const [builderTab, setBuilderTab] = useState('rules_actions');

  const isPremium = organization?.plan === 'Premium';
  const hasConnectedGmail = Boolean(oauthStatus?.google?.connected);
  const fallbackSenderId = user?.id || '';
  const connectedAccounts = hasConnectedGmail
    ? [{ id: fallbackSenderId, email: oauthStatus?.google?.email || user?.email || 'Connected Gmail' }]
    : [];

  // ── Load ──────────────────────────────────────────────────────────────────

  const loadRules = useCallback(async () => {
    try {
      const data = await apiRequest('/automations', { token });
      setRules(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to load automations');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadRules(); }, [loadRules]);

  // ── Form helpers ──────────────────────────────────────────────────────────

  function openCreate() {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    setEditingRule(null);
    setForm({
      ...EMPTY_FORM,
      sender_user_id: hasConnectedGmail ? (connectedAccounts[0]?.id || fallbackSenderId) : '',
      steps: [EMPTY_STEP(0)],
    });
    setFormError('');
    setShowConditions(false);
    setShowSafety(false);
    setShowAiGoal(false);
    setAiGoal('');
    setBuilderTab('triggers');
    setShowForm(true);
  }

  function openEdit(rule) {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    setEditingRule(rule);
    setForm({
      name: rule.name || '',
      trigger: rule.trigger || 'manual',
      sender_user_id: rule.sender_user_id || (hasConnectedGmail ? fallbackSenderId : ''),
      steps: (rule.steps || [EMPTY_STEP(0)]).map((s) => ({
        step_order: s.step_order,
        delay_value: s.delay_value ?? 0,
        delay_unit: s.delay_unit || 'days',
        subject: s.subject || '',
        body: s.body || '',
      })),
      conditions: (rule.conditions || []).map((c) => ({ ...c })),
      safety: {
        stop_if_reply: rule.safety?.stop_if_reply ?? false,
        stop_if_deal_closed: rule.safety?.stop_if_deal_closed ?? true,
        stop_if_bounce: rule.safety?.stop_if_bounce ?? true,
        max_emails: rule.safety?.max_emails ?? '',
      },
    });
    setFormError('');
    setShowConditions((rule.conditions || []).length > 0);
    setShowSafety(false);
    setShowAiGoal(false);
    setAiGoal('');
    setBuilderTab('rules_actions');
    setShowForm(true);
  }

  useEffect(() => {
    if (!showForm || !hasConnectedGmail || form.sender_user_id || !fallbackSenderId) return;
    setForm((prev) => ({ ...prev, sender_user_id: fallbackSenderId }));
  }, [showForm, hasConnectedGmail, form.sender_user_id, fallbackSenderId]);

  const setField = (key, value) => setForm((p) => ({ ...p, [key]: value }));
  const setSafety = (key, value) => setForm((p) => ({ ...p, safety: { ...p.safety, [key]: value } }));

  // ── Steps ─────────────────────────────────────────────────────────────────

  function addStep() {
    setForm((p) => ({
      ...p,
      steps: [...p.steps, EMPTY_STEP(p.steps.length)],
    }));
  }

  function removeStep(idx) {
    setForm((p) => {
      const next = p.steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, step_order: i }));
      return { ...p, steps: next };
    });
  }

  function setStep(idx, key, value) {
    setForm((p) => ({
      ...p,
      steps: p.steps.map((s, i) => (i === idx ? { ...s, [key]: value } : s)),
    }));
  }

  // ── Conditions ────────────────────────────────────────────────────────────

  function addCondition() {
    setForm((p) => ({ ...p, conditions: [...p.conditions, { ...EMPTY_CONDITION }] }));
  }

  function openConditionsEditor() {
    setShowConditions(true);
    setForm((p) => (
      p.conditions.length > 0
        ? p
        : { ...p, conditions: [...p.conditions, { ...EMPTY_CONDITION }] }
    ));
  }

  function removeCondition(idx) {
    setForm((p) => ({ ...p, conditions: p.conditions.filter((_, i) => i !== idx) }));
  }

  function setCondition(idx, key, value) {
    setForm((p) => {
      const conditions = p.conditions.map((c, i) => {
        if (i !== idx) return c;
        const updated = { ...c, [key]: value };
        if (key === 'field') {
          updated.operator = CONDITION_OPERATORS[value]?.[0]?.value || 'eq';
          updated.value = '';
        }
        return updated;
      });
      return { ...p, conditions };
    });
  }

  // ── Save ──────────────────────────────────────────────────────────────────

  async function handleSave(activate = false) {
    setFormError('');
    if (!isPremium) {
      setFormError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    if (!form.name.trim())     { setFormError('Automation name is required.'); return; }
    if (!hasConnectedGmail)    { setFormError('Connect Gmail first from Settings -> Integrations.'); return; }

    const senderUserId = form.sender_user_id || connectedAccounts[0]?.id || fallbackSenderId;
    if (!senderUserId)         { setFormError('Select a Gmail account to send from.'); return; }

    if (!form.steps.length)    { setFormError('At least one step is required.'); return; }
    for (const [i, step] of form.steps.entries()) {
      if (!step.subject.trim()) { setFormError(`Step ${i + 1}: subject is required.`); return; }
      if (!step.body.trim())    { setFormError(`Step ${i + 1}: body is required.`); return; }
    }

    const bodyPayload = {
      name: form.name.trim(),
      trigger: form.trigger,
      sender_user_id: senderUserId,
      steps: form.steps.map((s) => ({
        step_order: s.step_order,
        delay_value: parseInt(s.delay_value, 10) || 0,
        delay_unit: s.delay_unit,
        subject: s.subject.trim(),
        body: s.body.trim(),
      })),
      conditions: form.conditions
        .filter((c) => c.value.trim())
        .map((c) => ({ field: c.field, operator: c.operator, value: c.value.trim() })),
      safety: {
        stop_if_reply: form.safety.stop_if_reply,
        stop_if_deal_closed: form.safety.stop_if_deal_closed,
        stop_if_bounce: form.safety.stop_if_bounce,
        max_emails: form.safety.max_emails ? parseInt(form.safety.max_emails, 10) : null,
      },
    };

    setSaving(true);
    try {
      let rule = editingRule
        ? await apiRequest(`/automations/${editingRule.id}`, { token, method: 'PATCH', body: bodyPayload })
        : await apiRequest('/automations', { token, method: 'POST', body: bodyPayload });
      if (activate && rule?.id) {
        rule = await apiRequest(`/automations/${rule.id}/activate`, { token, method: 'POST' });
      }
      setShowForm(false);
      await loadRules();
    } catch (err) {
      setFormError(err.message || 'Failed to save automation');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(rule) {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    try {
      const ep = rule.status === 'active'
        ? `/automations/${rule.id}/pause`
        : `/automations/${rule.id}/activate`;
      await apiRequest(ep, { token, method: 'POST' });
      await loadRules();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(rule) {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    if (!window.confirm(`Delete automation "${rule.name}"?`)) return;
    try {
      await apiRequest(`/automations/${rule.id}`, { token, method: 'DELETE' });
      await loadRules();
    } catch (err) {
      setError(err.message || 'Failed to delete automation');
    }
  }

  // ── Enroll ────────────────────────────────────────────────────────────────

  function openEnroll(rule) {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    setEnrollRule(rule);
    setEnrollSelected([]);
    setEnrollSearch('');
    setEnrollStartStep(0);
  }

  async function handleEnroll() {
    if (!isPremium) {
      setError('Automation is a Premium feature. Upgrade in Settings to unlock it.');
      return;
    }
    if (!enrollRule || enrollSelected.length === 0) return;
    setEnrolling(true);
    try {
      const result = await apiRequest(`/automations/${enrollRule.id}/enroll`, {
        token, method: 'POST',
        body: { customer_ids: enrollSelected, start_step: enrollStartStep },
      });
      setEnrollRule(null);
      await loadRules();
      const skipped = result?.skipped_conditions ? ` ${result.skipped_conditions} skipped (conditions not met).` : '';
      alert(`Enrolled ${result?.enrolled ?? enrollSelected.length} customer(s).${skipped}`);
    } catch (err) {
      setError(err.message || 'Failed to enroll customers');
    } finally {
      setEnrolling(false);
    }
  }

  // ── AI: Generate full sequence ────────────────────────────────────────────

  async function handleGenerateSequence() {
    if (!isPremium) {
      setFormError('AI automation builder is available on Premium plan only.');
      return;
    }
    if (!aiGoal.trim()) return;
    setAiSeqLoading(true);
    try {
      const result = await apiRequest('/ai/generate-automation-sequence', {
        token, method: 'POST',
        body: { goal: aiGoal.trim(), num_steps: 3 },
      });
      if (result?.steps?.length) {
        setForm((p) => ({ ...p, steps: result.steps }));
        setShowAiGoal(false);
        setAiGoal('');
      }
    } catch (err) {
      setFormError(err.message || 'AI sequence generation failed');
    } finally {
      setAiSeqLoading(false);
    }
  }

  // ── AI: Generate single step ──────────────────────────────────────────────

  async function handleGenerateStepEmail(stepIdx) {
    if (!isPremium) {
      setFormError('AI automation builder is available on Premium plan only.');
      return;
    }
    setAiStepLoading(stepIdx);
    try {
      const result = await apiRequest('/ai/generate-email', {
        token, method: 'POST',
        body: {
          customer_name: 'Prospect',
          deal_stage: 'Follow-up',
          product: form.name?.trim() || 'KlyroCRM solution',
          last_interaction: 'No recent interaction logged.',
          tone: 'professional',
          user_notes: `Automation step ${stepIdx + 1}. Trigger: ${TRIGGERS.find((t) => t.value === form.trigger)?.label || form.trigger}. Rule: ${form.name}.`,
        },
      });
      if (result?.subject) setStep(stepIdx, 'subject', result.subject);
      if (result?.body)    setStep(stepIdx, 'body', result.body);
    } catch (err) {
      setFormError(err.message || 'AI generation failed');
    } finally {
      setAiStepLoading(null);
    }
  }

  // ── Enroll filter ─────────────────────────────────────────────────────────

  const filteredProspects = prospects.filter((p) => {
    const q = enrollSearch.toLowerCase();
    return !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q);
  });

  const activeTrigger = TRIGGERS.find((t) => t.value === form.trigger) || TRIGGERS[0];

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="atm-page">

      {/* ── Page header ── */}
      <div className="atm-page-header">
        <div className="atm-page-title-block">
          <div className="atm-page-icon"><Zap size={18} /></div>
          <div>
            <h1 className="atm-page-title">Automation</h1>
            <div className="atm-page-sub-row">
              <p className="atm-page-sub">Multi-step email sequences triggered by customer activity.</p>
              {!isPremium && (
                <LockedFeatureBadge message="Upgrade to Premium to unlock automation sequences." />
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="atm-btn-create"
          onClick={openCreate}
          disabled={!isPremium}
          title={!isPremium ? 'Premium feature' : 'Create automation'}
        >
          {isPremium ? <><Plus size={15} /> New Automation</> : <><Lock size={14} /> Premium Only</>}
        </button>
      </div>

      {!isPremium && (
        <div className="atm-premium-lock">
          <span>Automation is a Premium feature. Upgrade plan to create, edit, and enroll customers.</span>
          <Link to="/settings" className="atm-premium-link">Go to Settings</Link>
        </div>
      )}

      {error && (
        <div className="atm-alert-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>✕</button>
        </div>
      )}

      {/* ── List ── */}
      {loading ? (
        <div className="atm-skeleton-list">
          {[1, 2, 3].map((i) => <div key={i} className="atm-skeleton-card" />)}
        </div>
      ) : rules.length === 0 ? (
        <div className="atm-empty">
          <div className="atm-empty-icon"><Bot size={36} /></div>
          <p className="atm-empty-title">{isPremium ? 'No automations yet' : 'Automation is locked'}</p>
          <p className="atm-empty-sub">
            {isPremium
              ? 'Create your first rule to start sending scheduled email sequences automatically.'
              : 'Upgrade to Premium to unlock multi-step automation and AI sequence building.'}
          </p>
          <button type="button" className="atm-btn-create" onClick={openCreate} disabled={!isPremium}>
            {isPremium ? <><Plus size={14} /> Create Automation</> : <><Lock size={14} /> Premium Only</>}
          </button>
        </div>
      ) : (
        <div className="atm-list">
          {rules.map((rule) => {
            const meta = STATUS_META[rule.status] || STATUS_META.draft;
            const trigger = TRIGGERS.find((t) => t.value === rule.trigger);
            const TIcon = trigger?.Icon || Zap;
            const steps = rule.steps || [];
            const stats = rule.stats || {};
            return (
              <div key={rule.id} className="atm-card">
                <div className="atm-card-accent" style={{ background: meta.dot }} />
                <div className="atm-card-body">
                  <div className="atm-card-top">
                    <div className="atm-card-info">
                      <div className="atm-card-title-row">
                        <span className="atm-card-name">{rule.name}</span>
                        <span className="atm-status-pill" style={{ color: meta.color, background: meta.bg }}>
                          <span className="atm-status-dot" style={{ background: meta.dot }} />
                          {meta.label}
                        </span>
                      </div>
                      <div className="atm-card-chips">
                        <span className="atm-chip"><TIcon size={11} /> {trigger?.label || rule.trigger}</span>
                        <span className="atm-chip"><Clock size={11} /> {steps.length} step{steps.length !== 1 ? 's' : ''}</span>
                        {(rule.conditions || []).length > 0 && (
                          <span className="atm-chip">
                            <SlidersHorizontal size={11} />
                            {rule.conditions.length} condition{rule.conditions.length !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="atm-card-actions">
                      <button type="button" className="atm-icon-btn" onClick={() => openEnroll(rule)} title="Enroll customers" disabled={!isPremium}>
                        <Users size={14} />
                      </button>
                      <button type="button" className="atm-icon-btn" onClick={() => openEdit(rule)} title="Edit" disabled={!isPremium}>
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`atm-icon-btn ${rule.status === 'active' ? 'atm-icon-btn-warn' : 'atm-icon-btn-green'}`}
                        onClick={() => toggleStatus(rule)}
                        title={rule.status === 'active' ? 'Pause' : 'Activate'}
                        disabled={!isPremium}
                      >
                        {rule.status === 'active' ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                      </button>
                      <button type="button" className="atm-icon-btn atm-icon-btn-danger" onClick={() => handleDelete(rule)} title="Delete" disabled={!isPremium}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Analytics */}
                  <div className="atm-card-stats">
                    <div className="atm-stat">
                      <Mail size={12} />
                      <span>{stats.emails_sent ?? rule.emails_sent ?? 0}</span>
                      <span className="atm-stat-label">sent</span>
                    </div>
                    <div className="atm-stat-divider" />
                    <div className="atm-stat">
                      <Users size={12} />
                      <span>{stats.enrollments_active || 0}</span>
                      <span className="atm-stat-label">active</span>
                    </div>
                    <div className="atm-stat-divider" />
                    <div className="atm-stat">
                      <span style={{ color: '#10b981', fontSize: 12 }}>✓</span>
                      <span>{stats.enrollments_completed || 0}</span>
                      <span className="atm-stat-label">completed</span>
                    </div>
                    {(stats.enrollments_stopped || 0) > 0 && (
                      <>
                        <div className="atm-stat-divider" />
                        <div className="atm-stat">
                          <span style={{ color: '#ef4444', fontSize: 12 }}>⊘</span>
                          <span>{stats.enrollments_stopped}</span>
                          <span className="atm-stat-label">stopped</span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Step preview */}
                  {steps[0] && (
                    <div className="atm-card-preview">
                      <Mail size={12} className="atm-card-preview-icon" />
                      <div>
                        <p className="atm-card-preview-subject">{steps[0].subject}</p>
                        <p className="atm-card-preview-body">
                          {(steps[0].body || '').replace(/<[^>]+>/g, '').slice(0, 110)}…
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Create / Edit flow builder ── */}
      {showForm && (
        <div className="atm-overlay atm-builder-overlay" onClick={() => setShowForm(false)}>
          <div className="atm-builder-panel" onClick={(e) => e.stopPropagation()}>

            <div className="atm-builder-header">
              <div className="atm-builder-title-block">
                <div className="atm-panel-icon"><Zap size={15} /></div>
                <div>
                  <h2 className="atm-panel-title">{editingRule ? 'Edit Automation' : 'New Automation'}</h2>
                  <p className="atm-panel-sub">Design your automation with a simple visual flow.</p>
                </div>
              </div>
              <button type="button" className="atm-panel-close" onClick={() => setShowForm(false)}>✕</button>
            </div>

            <div className="atm-builder-body">
              <aside className="atm-builder-sidebar">
                <div className="atm-builder-sidebar-head">
                  <h3 className="atm-builder-sidebar-title">Add step</h3>
                  <p className="atm-builder-sidebar-sub">Pick trigger, rules, and actions from here.</p>
                </div>

                <div className="atm-builder-tab-row">
                  <button
                    type="button"
                    className={`atm-builder-tab-btn ${builderTab === 'triggers' ? 'active' : ''}`}
                    onClick={() => setBuilderTab('triggers')}
                  >
                    Triggers
                  </button>
                  <button
                    type="button"
                    className={`atm-builder-tab-btn ${builderTab === 'rules_actions' ? 'active' : ''}`}
                    onClick={() => setBuilderTab('rules_actions')}
                  >
                    Rules & actions
                  </button>
                </div>

                {builderTab === 'triggers' ? (
                  <div className="atm-builder-library">
                    {TRIGGERS.map(({ value, label, sub, Icon }) => (
                      <button
                        key={value}
                        type="button"
                        className={`atm-builder-item ${form.trigger === value ? 'active' : ''}`}
                        onClick={() => setField('trigger', value)}
                      >
                        <Icon size={15} />
                        <div>
                          <span className="atm-builder-item-title">{label}</span>
                          <span className="atm-builder-item-sub">{sub}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="atm-builder-library">
                    <p className="atm-builder-group-label">Rules</p>
                    <button type="button" className="atm-builder-item" onClick={openConditionsEditor}>
                      <SlidersHorizontal size={15} />
                      <div>
                        <span className="atm-builder-item-title">Condition</span>
                        <span className="atm-builder-item-sub">Filter who enters this flow</span>
                      </div>
                    </button>
                    <button type="button" className="atm-builder-item" onClick={addStep}>
                      <Clock size={15} />
                      <div>
                        <span className="atm-builder-item-title">Delay + email</span>
                        <span className="atm-builder-item-sub">Create another timed step</span>
                      </div>
                    </button>

                    <p className="atm-builder-group-label">Actions</p>
                    <button type="button" className="atm-builder-item" onClick={addStep}>
                      <Mail size={15} />
                      <div>
                        <span className="atm-builder-item-title">Send email</span>
                        <span className="atm-builder-item-sub">Add a new follow-up message</span>
                      </div>
                    </button>
                    <button type="button" className="atm-builder-item" onClick={() => setShowSafety((v) => !v)}>
                      <ShieldCheck size={15} />
                      <div>
                        <span className="atm-builder-item-title">Safety controls</span>
                        <span className="atm-builder-item-sub">Stop rules and limits</span>
                      </div>
                    </button>
                    <button type="button" className="atm-builder-item" onClick={() => setShowAiGoal((v) => !v)}>
                      <Sparkles size={15} />
                      <div>
                        <span className="atm-builder-item-title">AI sequence helper</span>
                        <span className="atm-builder-item-sub">Generate full sequence ideas</span>
                      </div>
                    </button>
                  </div>
                )}
              </aside>

              <section className="atm-builder-canvas">
                {formError && (
                  <div className="atm-form-error"><span>⚠ {formError}</span></div>
                )}

                <div className="atm-builder-meta-grid">
                  <div className="atm-builder-meta-card">
                    <p className="atm-section-label">Rule Name</p>
                    <input
                      className="atm-input"
                      value={form.name}
                      onChange={(e) => setField('name', e.target.value)}
                      placeholder="e.g. Demo Follow-up Sequence"
                    />
                  </div>

                  <div className="atm-builder-meta-card">
                    <p className="atm-section-label">Send From (Gmail Account)</p>
                    {!hasConnectedGmail ? (
                      <div className="atm-no-account">
                        <Mail size={14} />
                        <span>No Gmail connected - go to</span>
                        <Link to="/settings" className="atm-no-account-link">Settings {'->'} Integrations</Link>
                      </div>
                    ) : (
                      <select
                        className="atm-input"
                        value={form.sender_user_id || connectedAccounts[0]?.id || ''}
                        onChange={(e) => setField('sender_user_id', e.target.value)}
                        disabled={connectedAccounts.length <= 1}
                      >
                        {connectedAccounts.map((u) => (
                          <option key={u.id} value={u.id}>{u.email}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="atm-builder-meta-card atm-builder-meta-wide">
                    <div className="atm-ai-bar">
                      <Sparkles size={14} style={{ color: 'var(--accent)' }} />
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink)' }}>AI Sequence Builder</span>
                      <button type="button" className="atm-ai-toggle" onClick={() => setShowAiGoal((v) => !v)}>
                        {showAiGoal ? 'Cancel' : 'Generate with AI'}
                      </button>
                    </div>

                    {showAiGoal && (
                      <div className="atm-ai-goal-row">
                        <input
                          className="atm-input"
                          value={aiGoal}
                          onChange={(e) => setAiGoal(e.target.value)}
                          placeholder="Describe your goal, e.g. 'Follow up leads who attended demo'"
                          onKeyDown={(e) => e.key === 'Enter' && handleGenerateSequence()}
                        />
                        <button
                          type="button"
                          className="atm-btn-activate"
                          onClick={handleGenerateSequence}
                          disabled={aiSeqLoading || !aiGoal.trim()}
                        >
                          {aiSeqLoading ? 'Generating…' : <><Sparkles size={13} /> Generate</>}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="atm-flow-track">
                  <div className="atm-flow-node atm-flow-node-trigger">
                    <div className="atm-flow-node-top">
                      <span className="atm-flow-node-kicker">Trigger</span>
                      <span className="atm-flow-node-title">{activeTrigger.label}</span>
                    </div>
                    <p className="atm-flow-node-sub">{activeTrigger.sub}</p>
                    <div className="atm-flow-trigger-row">
                      {TRIGGERS.map(({ value, label, Icon }) => (
                        <button
                          key={value}
                          type="button"
                          className={`atm-flow-trigger-pill ${form.trigger === value ? 'active' : ''}`}
                          onClick={() => setField('trigger', value)}
                        >
                          <Icon size={12} /> {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.steps.map((step, idx) => (
                    <div key={idx} className="atm-flow-stage">
                      <div className="atm-flow-connector" />

                      <div className="atm-step-card atm-flow-step-node">
                        <div className="atm-step-header">
                          <div className="atm-step-badge">Email {idx + 1}</div>

                          <div className="atm-step-delay">
                            {idx === 0 ? (
                              <span className="atm-step-delay-label">Send immediately</span>
                            ) : (
                              <>
                                <span className="atm-step-delay-label">Delay</span>
                                <input
                                  type="number"
                                  className="atm-delay-num"
                                  min="0"
                                  value={step.delay_value}
                                  onChange={(e) => setStep(idx, 'delay_value', e.target.value)}
                                />
                                <select
                                  className="atm-delay-unit"
                                  value={step.delay_unit}
                                  onChange={(e) => setStep(idx, 'delay_unit', e.target.value)}
                                >
                                  {DELAY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                                </select>
                                <span className="atm-step-delay-label">after previous</span>
                              </>
                            )}
                          </div>

                          {form.steps.length > 1 && (
                            <button type="button" className="atm-step-remove" onClick={() => removeStep(idx)} title="Remove step">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>

                        <div className="atm-field-group">
                          <div className="atm-field">
                            <label className="atm-field-label">Subject line</label>
                            <input
                              className="atm-input"
                              value={step.subject}
                              onChange={(e) => setStep(idx, 'subject', e.target.value)}
                              placeholder={
                                idx === 0
                                  ? 'e.g. Quick follow-up, {{customer_name}}'
                                  : idx === 1
                                    ? 'e.g. Any thoughts?'
                                    : 'e.g. Final check-in'
                              }
                            />
                          </div>

                          <div className="atm-field">
                            <div className="atm-body-label-row">
                              <label className="atm-field-label">Email body</label>
                              <button
                                type="button"
                                className="atm-ai-btn"
                                onClick={() => handleGenerateStepEmail(idx)}
                                disabled={aiStepLoading === idx}
                              >
                                {aiStepLoading === idx ? (
                                  <><svg className="spin-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" /></svg> Generating…</>
                                ) : (
                                  <><Sparkles size={11} /> AI</>
                                )}
                              </button>
                            </div>

                            <textarea
                              className="atm-input atm-textarea"
                              value={step.body}
                              onChange={(e) => setStep(idx, 'body', e.target.value)}
                              placeholder={"Hi {{customer_name}},\n\nI wanted to follow up...\n\nBest,\n{{sender_name}}"}
                              rows={5}
                            />
                          </div>

                          <div className="atm-vars">
                            <span className="atm-vars-label">Variables:</span>
                            {['{{customer_name}}', '{{company_name}}', '{{sender_name}}'].map((v) => (
                              <span
                                key={v}
                                className="atm-var-chip"
                                onClick={() => setStep(idx, 'body', step.body + v)}
                              >
                                {v}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="atm-flow-connector" />

                  <div className="atm-flow-add-row">
                    <button type="button" className="atm-flow-add-btn" onClick={addStep}>
                      <Plus size={14} /> Add action
                    </button>
                    <button type="button" className="atm-flow-add-btn" onClick={openConditionsEditor}>
                      <SlidersHorizontal size={14} /> Add condition
                    </button>
                  </div>

                  <div className="atm-flow-rule-grid">
                    <div className="atm-flow-rule-card">
                      <button
                        type="button"
                        className="atm-collapse-toggle"
                        onClick={() => {
                          if (showConditions) {
                            setShowConditions(false);
                            return;
                          }
                          openConditionsEditor();
                        }}
                      >
                        <SlidersHorizontal size={14} />
                        <span>Conditions ({form.conditions.length})</span>
                        {showConditions ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {showConditions && (
                        <div className="atm-conditions-block">
                          <p className="atm-conditions-hint">Only enroll customers who meet ALL conditions.</p>
                          {form.conditions.map((cond, idx) => {
                            const ops = CONDITION_OPERATORS[cond.field] || [{ value: 'eq', label: '=' }];
                            return (
                              <div key={idx} className="atm-condition-row">
                                <select
                                  className="atm-cond-select"
                                  value={cond.field}
                                  onChange={(e) => setCondition(idx, 'field', e.target.value)}
                                >
                                  {CONDITION_FIELDS.map((f) => (
                                    <option key={f.value} value={f.value}>{f.label}</option>
                                  ))}
                                </select>
                                <select
                                  className="atm-cond-op"
                                  value={cond.operator}
                                  onChange={(e) => setCondition(idx, 'operator', e.target.value)}
                                >
                                  {ops.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                                {CONDITION_VALUE_PRESETS[cond.field] ? (
                                  <select
                                    className="atm-cond-value"
                                    value={cond.value}
                                    onChange={(e) => setCondition(idx, 'value', e.target.value)}
                                  >
                                    <option value="">Select value</option>
                                    {CONDITION_VALUE_PRESETS[cond.field].map((optionValue) => (
                                      <option key={optionValue} value={optionValue}>
                                        {optionValue.replace(/_/g, ' ')}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    className="atm-cond-value"
                                    value={cond.value}
                                    onChange={(e) => setCondition(idx, 'value', e.target.value)}
                                    placeholder={cond.field === 'deal_value' ? '1000' : 'Value...'}
                                  />
                                )}
                                <button type="button" className="atm-step-remove" onClick={() => removeCondition(idx)}>
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            );
                          })}
                          <button type="button" className="atm-add-cond-btn" onClick={addCondition}>
                            <Plus size={12} /> Add Condition
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="atm-flow-rule-card">
                      <button
                        type="button"
                        className="atm-collapse-toggle"
                        onClick={() => setShowSafety((v) => !v)}
                      >
                        <ShieldCheck size={14} />
                        <span>Safety controls</span>
                        {showSafety ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {showSafety && (
                        <div className="atm-safety-block">
                          <label className="atm-safety-row">
                            <input
                              type="checkbox"
                              checked={form.safety.stop_if_deal_closed}
                              onChange={(e) => setSafety('stop_if_deal_closed', e.target.checked)}
                            />
                            <span>Stop if deal is closed</span>
                          </label>
                          <label className="atm-safety-row">
                            <input
                              type="checkbox"
                              checked={form.safety.stop_if_bounce}
                              onChange={(e) => setSafety('stop_if_bounce', e.target.checked)}
                            />
                            <span>Stop if email bounces</span>
                          </label>
                          <label className="atm-safety-row">
                            <input
                              type="checkbox"
                              checked={form.safety.stop_if_reply}
                              onChange={(e) => setSafety('stop_if_reply', e.target.checked)}
                            />
                            <span>Stop if customer replies</span>
                          </label>

                          <div className="atm-safety-max">
                            <label className="atm-field-label">Max emails per customer (blank = unlimited)</label>
                            <input
                              type="number"
                              className="atm-input"
                              min="1"
                              value={form.safety.max_emails}
                              onChange={(e) => setSafety('max_emails', e.target.value)}
                              placeholder="e.g. 5"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="atm-flow-connector" />
                  <div className="atm-flow-node atm-flow-node-end">
                    <span>End flow</span>
                  </div>
                </div>
              </section>
            </div>

            <div className="atm-panel-footer atm-builder-footer">
              <button type="button" className="atm-btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="button" className="atm-btn-outline" onClick={() => handleSave(false)} disabled={saving}>
                {saving ? 'Saving…' : 'Save as Draft'}
              </button>
              <button type="button" className="atm-btn-activate" onClick={() => handleSave(true)} disabled={saving}>
                {saving ? 'Saving…' : <><PlayCircle size={14} /> Activate</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Enroll modal ── */}
      {enrollRule && (
        <div className="atm-overlay" onClick={() => setEnrollRule(null)}>
          <div className="atm-panel atm-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="atm-panel-header">
              <div className="atm-panel-header-left">
                <div className="atm-panel-icon"><Users size={15} /></div>
                <div>
                  <h2 className="atm-panel-title">Enroll Customers</h2>
                  <p className="atm-panel-sub">{enrollRule.name}</p>
                </div>
              </div>
              <button type="button" className="atm-panel-close" onClick={() => setEnrollRule(null)}>✕</button>
            </div>
            <div className="atm-panel-body">
              {/* Start step picker */}
              {(enrollRule.steps || []).length > 1 && (
                <div className="atm-field" style={{ marginBottom: 12 }}>
                  <label className="atm-field-label">Start from step</label>
                  <select
                    className="atm-input"
                    value={enrollStartStep}
                    onChange={(e) => setEnrollStartStep(Number(e.target.value))}
                  >
                    {(enrollRule.steps || []).map((s) => (
                      <option key={s.step_order} value={s.step_order}>
                        Step {s.step_order + 1}
                        {s.step_order === 0
                          ? ' (send immediately)'
                          : ` (after ${s.delay_value} ${s.delay_unit})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <input
                className="atm-input"
                placeholder="Search customers…"
                value={enrollSearch}
                onChange={(e) => setEnrollSearch(e.target.value)}
                style={{ marginBottom: 8 }}
              />
              <div className="atm-enroll-list">
                {filteredProspects.map((p) => {
                  const checked = enrollSelected.includes(p.id);
                  return (
                    <label key={p.id} className={`atm-enroll-item ${checked ? 'atm-enroll-checked' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEnrollSelected((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                          )
                        }
                      />
                      <div className="atm-enroll-avatar">{(p.firstName?.[0] || '?').toUpperCase()}</div>
                      <div className="atm-enroll-info">
                        <span className="atm-enroll-name">{p.firstName} {p.lastName}</span>
                        <span className="atm-enroll-email">{p.email}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
              {enrollSelected.length > 0 && (
                <div className="atm-enroll-count">
                  {enrollSelected.length} customer{enrollSelected.length !== 1 ? 's' : ''} selected
                </div>
              )}
            </div>
            <div className="atm-panel-footer">
              <button type="button" className="atm-btn-ghost" onClick={() => setEnrollRule(null)}>Cancel</button>
              <button
                type="button"
                className="atm-btn-activate"
                onClick={handleEnroll}
                disabled={enrolling || enrollSelected.length === 0}
              >
                {enrolling ? 'Enrolling…' : <><Users size={14} /> Enroll {enrollSelected.length}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
