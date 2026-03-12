import { ChevronDown, ChevronUp, Eye, Mail, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AssigneePicker from '../components/AssigneePicker';
import Badge from '../components/Badge';
import Card from '../components/Card';
import CompanyDetailsOverlay from '../components/CompanyDetailsOverlay';
import DealDetailsOverlay from '../components/DealDetailsOverlay';
import EmailComposerModal from '../components/EmailComposerModal';
import HumorousEmptyState from '../components/HumorousEmptyState';
import PipelineBoard from '../components/PipelineBoard';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { opportunityStages } from '../utils/constants';
import { formatCurrencyINR, formatDate, getDaysPastDue, getDaysSince } from '../utils/formatters';

const stageTone = {
  Discovery: 'default',
  Discussion: 'info',
  Proposal: 'warning',
  Negotiation: 'warning',
  'Closed Won': 'success',
  'Closed Lost': 'danger',
};

const lostReasonOptions = ['Price', 'Competitor', 'Budget', 'No Response', 'Other'];
const stageGroups = [
  { id: 'talking',     title: 'Talking',     stages: ['Discovery', 'Discussion'] },
  { id: 'proposal',    title: 'Proposal',    stages: ['Proposal'] },
  { id: 'negotiation', title: 'Negotiation', stages: ['Negotiation'] },
  { id: 'won',         title: 'Won',         stages: ['Closed Won'] },
  { id: 'lost',        title: 'Lost',        stages: ['Closed Lost'] },
];

const QUICK_ADD_EMPTY = {
  title: '',
  value: '',
  expectedCloseDate: '',
  personId: '',
  companyId: '',
  ownerId: '',
};
const FOLLOW_UP_EMPTY = {
  title: '',
  relatedPersonId: '',
  dueDate: '',
  priority: 'Medium',
  repeat: 'None',
};
const FOLLOW_UP_REPEAT_OPTIONS = ['None', 'Daily', 'Every 3 Days', 'Weekly', 'Monthly'];

function getDateAfterDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function isClosedOpportunity(stage) {
  return stage === 'Closed Won' || stage === 'Closed Lost';
}

function getRowAccent(opportunity, overdueDays, staleDays) {
  if (overdueDays > 0) {
    return 'row-accent-overdue';
  }
  if (staleDays > 14) {
    return 'row-accent-stale';
  }
  if (opportunity.stage === 'Closed Won') {
    return 'row-accent-active';
  }
  return 'row-accent-neutral';
}

function isClosingSoon(opportunity) {
  if (!opportunity?.expectedCloseDate) {
    return false;
  }
  const closeDate = new Date(opportunity.expectedCloseDate);
  if (Number.isNaN(closeDate.getTime())) {
    return false;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  closeDate.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((closeDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays <= 7;
}

function getDealMomentum(opportunity) {
  if (isClosedOpportunity(opportunity.stage)) return null;
  const staleDays = getDaysSince(opportunity.stageEnteredAt || opportunity.createdAt);
  if (staleDays <= 2 || isClosingSoon(opportunity)) {
    return { label: 'Hot', emoji: '🔥', color: '#ef4444', bg: 'rgba(239,68,68,0.08)' };
  }
  if (staleDays <= 7) {
    return { label: 'Active', emoji: '⚡', color: '#f59e0b', bg: 'rgba(245,158,11,0.08)' };
  }
  return { label: 'Cold', emoji: '❄️', color: '#64748b', bg: 'rgba(100,116,139,0.08)' };
}

function TableSkeleton() {
  return (
    <Card className="overflow-hidden p-0">
      <div className="space-y-2 p-4">
        {Array.from({ length: 7 }).map((_, index) => (
          <div key={`skeleton-row-${index}`} className="data-skeleton h-12 w-full" />
        ))}
      </div>
    </Card>
  );
}

export default function OpportunitiesPage() {
  usePageTitle('Deals');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user: currentUser } = useAuth();
  const {
    opportunities,
    organizations,
    users,
    updateOpportunityStage,
    updateDeal,
    deleteDeal,
    addDeal,
    addFollowUp,
    loading,
    error,
    tasks,
    prospects,
    activities,
  } = useData();
  const canDeleteDeal = currentUser?.role === 'Admin';

  const [view, setView] = useState('pipeline');
  const [lossDraft, setLossDraft] = useState(null);
  const [lossReason, setLossReason] = useState('Price');
  const [emailDeal, setEmailDeal] = useState(null);
  const [actionError, setActionError] = useState('');
  const [updatingStageId, setUpdatingStageId] = useState('');
  const [editingDeal, setEditingDeal] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    value: '',
    expectedCloseDate: '',
    ownerId: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [wonPulseId, setWonPulseId] = useState('');

  // Quick-add deal modal (triggered from column headers)
  const [quickAddStage, setQuickAddStage] = useState(null);
  const [quickAddForm, setQuickAddForm] = useState(QUICK_ADD_EMPTY);
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const [quickAddError, setQuickAddError] = useState('');
  const [focusedDealId, setFocusedDealId] = useState('');
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [followUpComposer, setFollowUpComposer] = useState(null);
  const [followUpForm, setFollowUpForm] = useState({ ...FOLLOW_UP_EMPTY });
  const [followUpSaving, setFollowUpSaving] = useState(false);
  const [followUpError, setFollowUpError] = useState('');
  const [companyDetailsId, setCompanyDetailsId] = useState('');
  const [selectedDealId, setSelectedDealId] = useState('');
  const focusMode = searchParams.get('focus');
  const forcedView = searchParams.get('view');

  // New list-view state
  const [filterStageOpen, setFilterStageOpen] = useState(true);
  const [filterOwnerOpen, setFilterOwnerOpen] = useState(true);
  const [filterCompanyOpen, setFilterCompanyOpen] = useState(true);
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [stageFilter, setStageFilter] = useState('All');
  const [ownerFilter, setOwnerFilter] = useState('All');
  const [companyFilter, setCompanyFilter] = useState('All');
  const [listSearch, setListSearch] = useState('');

  const resolveOrganizationName = (organizationId) =>
    organizations.find((organization) => organization.id === organizationId)?.organizationName ||
    'Unknown Company';
  const resolveOwnerName = (ownerId) =>
    users.find((user) => user.id === ownerId)?.name || 'Unassigned';
  const resolveProspect = (prospectId) => prospects.find((prospect) => prospect.id === prospectId) || null;

  const getOverdueDays = (opportunity) =>
    isClosedOpportunity(opportunity.stage) ? 0 : getDaysPastDue(opportunity.expectedCloseDate);

  const getStaleDays = (opportunity) =>
    isClosedOpportunity(opportunity.stage)
      ? 0
      : getDaysSince(opportunity.stageEnteredAt || opportunity.createdAt);

  const visibleOpportunities = useMemo(() => {
    if (!focusMode) {
      return opportunities;
    }

    if (focusMode === 'inactive') {
      return opportunities.filter(
        (opportunity) =>
          !isClosedOpportunity(opportunity.stage) &&
          getDaysSince(opportunity.stageEnteredAt || opportunity.createdAt) >= 5,
      );
    }

    if (focusMode === 'closing') {
      return opportunities.filter(
        (opportunity) => !isClosedOpportunity(opportunity.stage) && isClosingSoon(opportunity),
      );
    }

    if (focusMode === 'overdue') {
      return opportunities.filter(
        (opportunity) =>
          !isClosedOpportunity(opportunity.stage) &&
          getDaysPastDue(opportunity.expectedCloseDate) > 0,
      );
    }

    return opportunities;
  }, [focusMode, opportunities]);

  const boardColumns = useMemo(
    () =>
      stageGroups.map((group) => ({
        ...group,
        items: visibleOpportunities.filter((opportunity) => group.stages.includes(opportunity.stage)),
      })),
    [visibleOpportunities],
  );

  const activeValue = visibleOpportunities
    .filter((item) => !isClosedOpportunity(item.stage))
    .reduce((sum, item) => sum + Number(item.value || 0), 0);
  const staleCount = visibleOpportunities.filter(
    (item) => !isClosedOpportunity(item.stage) && getStaleDays(item) > 14,
  ).length;
  const overdueCount = visibleOpportunities.filter(
    (item) => !isClosedOpportunity(item.stage) && getOverdueDays(item) > 0,
  ).length;

  const focusedDeal =
    visibleOpportunities.find((opportunity) => opportunity.id === focusedDealId) ||
    visibleOpportunities[0] ||
    null;

  const selectedCompany = useMemo(
    () => organizations.find((organization) => organization.id === companyDetailsId) || null,
    [companyDetailsId, organizations],
  );

  const selectedDeal = useMemo(
    () => opportunities.find((opportunity) => opportunity.id === selectedDealId) || null,
    [opportunities, selectedDealId],
  );

  const followUpDeal = followUpComposer?.deal || null;

  // Filtered list for the list view
  const listOpportunities = useMemo(() => {
    let items = visibleOpportunities;
    if (stageFilter !== 'All') {
      items = items.filter((o) => o.stage === stageFilter);
    }
    if (ownerFilter !== 'All') {
      items = items.filter((o) => o.assignedOwner === ownerFilter);
    }
    if (companyFilter === 'Unassigned') {
      items = items.filter((o) => !o.organization);
    } else if (companyFilter !== 'All') {
      items = items.filter((o) => o.organization === companyFilter);
    }
    if (listSearch.trim()) {
      const q = listSearch.toLowerCase();
      items = items.filter(
        (o) =>
          o.opportunityName?.toLowerCase().includes(q) ||
          resolveOrganizationName(o.organization).toLowerCase().includes(q),
      );
    }
    return items;
  }, [visibleOpportunities, stageFilter, ownerFilter, companyFilter, listSearch]);

  const hasListFilters =
    stageFilter !== 'All' || ownerFilter !== 'All' || companyFilter !== 'All' || listSearch.trim();

  // Row selection helpers
  const toggleRow = (id) =>
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedVisibleCount = useMemo(
    () => listOpportunities.filter((opportunity) => selectedRows.has(opportunity.id)).length,
    [listOpportunities, selectedRows],
  );

  const toggleAll = () => {
    const visibleIds = listOpportunities.map((opportunity) => opportunity.id);
    if (!visibleIds.length) {
      return;
    }

    setSelectedRows((prev) => {
      const next = new Set(prev);
      const allVisibleSelected = visibleIds.every((id) => next.has(id));
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const allSelected = listOpportunities.length > 0 && selectedVisibleCount === listOpportunities.length;

  useEffect(() => {
    if (!visibleOpportunities.length) {
      setFocusedDealId('');
      return;
    }
    if (!focusedDealId || !visibleOpportunities.some((opportunity) => opportunity.id === focusedDealId)) {
      setFocusedDealId(visibleOpportunities[0].id);
    }
  }, [focusedDealId, visibleOpportunities]);

  useEffect(() => {
    if (forcedView === 'table' || focusMode) {
      setView('list');
    }
  }, [forcedView, focusMode]);

  useEffect(() => {
    if (!selectedDealId) {
      return;
    }
    if (!opportunities.some((opportunity) => opportunity.id === selectedDealId)) {
      setSelectedDealId('');
    }
  }, [opportunities, selectedDealId]);

  const focusTimeline = useMemo(() => {
    if (!focusedDeal) {
      return [];
    }

    const items = [
      {
        id: 'created',
        label: 'Deal created',
        detail: focusedDeal.opportunityName,
        timestamp: focusedDeal.createdAt,
      },
      {
        id: 'stage',
        label: `Moved to ${focusedDeal.stage}`,
        detail: 'Current pipeline stage',
        timestamp: focusedDeal.stageEnteredAt || focusedDeal.createdAt,
      },
      focusedDeal.expectedCloseDate
        ? {
            id: 'close',
            label: 'Expected close date',
            detail: formatDate(focusedDeal.expectedCloseDate),
            timestamp: focusedDeal.expectedCloseDate,
          }
        : null,
      focusedDeal.lostReason
        ? {
            id: 'lost-reason',
            label: 'Closed lost reason',
            detail: focusedDeal.lostReason,
            timestamp:
              focusedDeal.stageEnteredAt || focusedDeal.expectedCloseDate || focusedDeal.createdAt,
          }
        : null,
    ].filter(Boolean);

    return items.sort((first, second) => new Date(second.timestamp) - new Date(first.timestamp));
  }, [focusedDeal]);

  const latestActivityByProspect = useMemo(() => {
    const map = new Map();
    activities.forEach((activity) => {
      if (!activity.prospectId || !activity.timestamp) {
        return;
      }
      const existing = map.get(activity.prospectId);
      if (!existing || new Date(activity.timestamp) > new Date(existing.timestamp)) {
        map.set(activity.prospectId, activity);
      }
    });
    return map;
  }, [activities]);

  const emailDealProspect = emailDeal?.customerId ? resolveProspect(emailDeal.customerId) : null;
  const emailDealProspectName = emailDealProspect
    ? `${emailDealProspect.firstName || ''} ${emailDealProspect.lastName || ''}`.trim()
    : '';
  const emailDealLatestActivity = emailDealProspect?.id
    ? latestActivityByProspect.get(emailDealProspect.id)
    : null;
  const emailDealLastInteraction = emailDealLatestActivity?.message
    || (emailDealLatestActivity?.timestamp
      ? `Last interaction on ${formatDate(emailDealLatestActivity.timestamp)}`
      : 'No recent interaction logged.');

  const handleStageChange = async (opportunity, nextStage) => {
    if (nextStage === opportunity.stage) {
      return;
    }

    if (nextStage === 'Closed Lost') {
      setLossDraft(opportunity);
      setLossReason(opportunity.lostReason || 'Price');
      return;
    }

    setActionError('');
    setUpdatingStageId(opportunity.id);
    try {
      await updateOpportunityStage(opportunity.id, nextStage, null);
      if (nextStage === 'Closed Won') {
        setWonPulseId(opportunity.id);
        window.setTimeout(() => setWonPulseId(''), 850);
      }
    } catch (stageError) {
      setActionError(stageError instanceof Error ? stageError.message : 'Could not update stage');
    } finally {
      setUpdatingStageId('');
    }
  };

  const confirmLostStage = async () => {
    if (!lossDraft || !lossReason) {
      return;
    }
    setActionError('');
    setUpdatingStageId(lossDraft.id);
    try {
      await updateOpportunityStage(lossDraft.id, 'Closed Lost', lossReason);
      setLossDraft(null);
      setLossReason('Price');
    } catch (stageError) {
      setActionError(stageError instanceof Error ? stageError.message : 'Could not update stage');
    } finally {
      setUpdatingStageId('');
    }
  };

  const openCompanyDetails = useCallback(
    (organizationId) => {
      if (!organizationId) {
        return;
      }
      if (!organizations.some((organization) => organization.id === organizationId)) {
        return;
      }
      setCompanyDetailsId(organizationId);
    },
    [organizations],
  );

  const openFollowUpComposer = useCallback((deal, mode = 'quick') => {
    if (!deal) {
      return;
    }
    setFollowUpComposer({ deal, mode });
    setFollowUpForm({
      title: `Follow up: ${deal.opportunityName}`,
      relatedPersonId: deal.customerId || '',
      dueDate: mode === 'quick' ? getDateAfterDays(3) : '',
      priority: mode === 'quick' ? 'High' : 'Medium',
      repeat: 'None',
    });
    setFollowUpError('');
  }, []);

  const closeFollowUpComposer = useCallback(() => {
    if (followUpSaving) {
      return;
    }
    setFollowUpComposer(null);
    setFollowUpForm({ ...FOLLOW_UP_EMPTY });
    setFollowUpError('');
  }, [followUpSaving]);

  const submitFollowUp = async (event) => {
    event.preventDefault();
    if (!followUpForm.title.trim()) {
      setFollowUpError('Task title is required');
      return;
    }

    setFollowUpSaving(true);
    setFollowUpError('');
    try {
      await addFollowUp({
        title: followUpForm.title,
        relatedPersonId: followUpForm.relatedPersonId || followUpDeal?.customerId || '',
        dueDate: followUpForm.dueDate || getDateAfterDays(3),
        priority: followUpForm.priority,
        repeat: followUpForm.repeat,
        taskType: 'Follow-up',
      });
      setFollowUpComposer(null);
      setFollowUpForm({ ...FOLLOW_UP_EMPTY });
    } catch (submitError) {
      setFollowUpError(submitError instanceof Error ? submitError.message : 'Could not create follow-up');
    } finally {
      setFollowUpSaving(false);
    }
  };

  const openQuickAdd = useCallback((stage) => {
    setQuickAddStage(stage);
    setQuickAddForm({
      ...QUICK_ADD_EMPTY,
      ownerId: currentUser?.id || users[0]?.id || '',
    });
    setQuickAddError('');
  }, [currentUser?.id, users]);

  const openDealDetails = useCallback((deal) => {
    if (!deal?.id) {
      return;
    }
    setSelectedDealId(deal.id);
  }, []);

  const submitQuickAdd = async (event) => {
    event.preventDefault();
    if (!quickAddForm.title.trim()) return;
    setQuickAddSaving(true);
    setQuickAddError('');
    try {
      await addDeal({
        title: quickAddForm.title,
        personId: quickAddForm.personId,
        companyId: quickAddForm.companyId,
        value: quickAddForm.value,
        stage: quickAddStage,
        expectedCloseDate: quickAddForm.expectedCloseDate,
        ownerId: quickAddForm.ownerId || currentUser?.id || users[0]?.id,
      });
      setQuickAddStage(null);
    } catch (e) {
      setQuickAddError(e instanceof Error ? e.message : 'Could not add deal');
    } finally {
      setQuickAddSaving(false);
    }
  };

  const openEditOpportunity = (opportunity) => {
    setEditingDeal(opportunity);
    setEditForm({
      title: opportunity.opportunityName || '',
      value: String(opportunity.value ?? 0),
      expectedCloseDate: opportunity.expectedCloseDate || '',
      ownerId: opportunity.assignedOwner || currentUser?.id || users[0]?.id || '',
    });
    setActionError('');
  };

  const submitDealEdit = async (event) => {
    event.preventDefault();
    if (!editingDeal || !editForm.title.trim()) {
      return;
    }
    const numericValue = Number(editForm.value);
    if (Number.isNaN(numericValue) || numericValue < 0) {
      setActionError('Deal value must be a valid positive number');
      return;
    }

    setActionError('');
    setSavingEdit(true);
    try {
      await updateDeal(editingDeal.id, {
        title: editForm.title.trim(),
        value: numericValue,
        expectedCloseDate: editForm.expectedCloseDate || null,
        ownerId: editForm.ownerId || null,
      });
      setEditingDeal(null);
    } catch (editError) {
      setActionError(editError instanceof Error ? editError.message : 'Could not update deal');
    } finally {
      setSavingEdit(false);
    }
  };

  const removeDeal = async (opportunity) => {
    if (!canDeleteDeal || !opportunity?.id) {
      return;
    }
    const confirmed = window.confirm(
      `Delete deal "${opportunity.opportunityName}"? This action cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    setActionError('');
    try {
      await deleteDeal(opportunity.id);
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not delete deal');
    }
  };

  // Map stageTone values to crm-badge colour classes
  const stageBadgeColorMap = {
    default: 'crm-badge-gray',
    info: 'crm-badge-blue',
    warning: 'crm-badge-amber',
    success: 'crm-badge-green',
    danger: 'crm-badge-red',
  };

  return (
    <>
      {/* ── View toggle tabs ─────────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          gap: 0,
          borderBottom: '1px solid var(--card-border)',
          background: 'var(--card)',
          padding: '0 16px',
        }}
      >
        <button
          type="button"
          onClick={() => setView('list')}
          style={{
            padding: '10px 16px',
            fontSize: 13,
            fontWeight: 600,
            color: view === 'list' ? 'var(--accent-strong)' : 'var(--ink-muted)',
            background: 'none',
            border: 'none',
            borderBottom: view === 'list' ? '2px solid var(--accent-strong)' : '2px solid transparent',
            cursor: 'pointer',
          }}
        >
          List View
        </button>
        <button
          type="button"
          onClick={() => setView('pipeline')}
          style={{
            padding: '10px 16px',
            fontSize: 13,
            fontWeight: 600,
            color: view === 'pipeline' ? 'var(--accent-strong)' : 'var(--ink-muted)',
            background: 'none',
            border: 'none',
            borderBottom: view === 'pipeline' ? '2px solid var(--accent-strong)' : '2px solid transparent',
            cursor: 'pointer',
          }}
        >
          Pipeline View
        </button>
      </div>

      {view === 'pipeline' ? (
        /* ── Pipeline View ──────────────────────────────────────────────── */
        <div style={{ padding: 16 }}>
          {/* Stats row */}
          {!loading && (
            <div className="pipeline-stats-row">
              <div className="pipeline-stat">
                <span className="pipeline-stat-label">Active Value</span>
                <span className="pipeline-stat-value">{formatCurrencyINR(activeValue)}</span>
              </div>
              <div className="pipeline-stat-divider" />
              <div className="pipeline-stat">
                <span className="pipeline-stat-label">Active Deals</span>
                <span className="pipeline-stat-value">
                  {visibleOpportunities.filter((o) => !isClosedOpportunity(o.stage)).length}
                </span>
              </div>
              <div className="pipeline-stat-divider" />
              <div className="pipeline-stat">
                <span className="pipeline-stat-label">Overdue</span>
                <span
                  className="pipeline-stat-value"
                  style={{ color: overdueCount > 0 ? '#ef4444' : undefined }}
                >
                  {overdueCount}
                </span>
              </div>
              <div className="pipeline-stat-divider" />
              <div className="pipeline-stat">
                <span className="pipeline-stat-label">Stale</span>
                <span
                  className="pipeline-stat-value"
                  style={{ color: staleCount > 0 ? '#f59e0b' : undefined }}
                >
                  {staleCount}
                </span>
              </div>
            </div>
          )}

          {/* Focus mode banner */}
          {focusMode && (
            <div
              className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm"
              style={{
                marginTop: 12,
                borderColor: 'var(--card-border)',
                background: 'var(--bg-soft)',
                color: 'var(--ink)',
              }}
            >
              <span>
                Filtered view: <strong>{focusMode}</strong>
              </span>
              <button
                type="button"
                className="btn-ghost px-2 py-1 text-xs"
                onClick={() => navigate('/opportunities')}
              >
                Clear filter
              </button>
            </div>
          )}

          {/* Focused deal panel */}
          {focusedDeal && (
            <div className="pipeline-focus-panel" style={{ marginTop: 12 }}>
              {/* Summary bar */}
              <div className="pipeline-focus-bar">
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                  <select
                    className="field pipeline-focus-select"
                    value={focusedDeal.id}
                    onChange={(e) => setFocusedDealId(e.target.value)}
                  >
                    {visibleOpportunities.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.opportunityName}
                      </option>
                    ))}
                  </select>
                  <Badge tone={stageTone[focusedDeal.stage]}>{focusedDeal.stage}</Badge>
                  <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                    {formatCurrencyINR(focusedDeal.value)}
                  </span>
                  <span className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    {resolveOwnerName(focusedDeal.assignedOwner)}
                  </span>
                  {focusedDeal.organization ? (
                    <button
                      type="button"
                      className="pipeline-company-link"
                      onClick={() => openCompanyDetails(focusedDeal.organization)}
                    >
                      {resolveOrganizationName(focusedDeal.organization)}
                    </button>
                  ) : (
                    <span className="text-sm" style={{ color: 'var(--ink-muted)', opacity: 0.7 }}>
                      Unassigned company
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary text-xs py-1.5 px-3"
                    onClick={() => setEmailDeal(focusedDeal)}
                  >
                    <Mail size={12} /> Email
                  </button>
                  <button
                    type="button"
                    className="btn-primary text-xs py-1.5 px-3"
                    onClick={() => handleStageChange(focusedDeal, 'Closed Won')}
                    disabled={
                      updatingStageId === focusedDeal.id || focusedDeal.stage === 'Closed Won'
                    }
                  >
                    Mark Won
                  </button>
                  <button
                    type="button"
                    className="pipeline-focus-toggle"
                    onClick={() => setTimelineOpen((v) => !v)}
                    title={timelineOpen ? 'Collapse' : 'Expand timeline'}
                  >
                    {timelineOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </div>

              {/* Smart follow-up suggestion */}
              {!isClosedOpportunity(focusedDeal.stage) &&
                (() => {
                  const staleDays = getDaysSince(
                    focusedDeal.stageEnteredAt || focusedDeal.createdAt,
                  );
                  const dealTasks = tasks.filter(
                    (t) =>
                      t.status !== 'Completed' &&
                      opportunities
                        .find((o) => o.id === focusedDeal.id)
                        ?.linkedProspects?.includes(t.relatedProspect),
                  );
                  const hasNoTask = dealTasks.length === 0;
                  if (staleDays < 3 && !hasNoTask) return null;
                  return (
                    <div className="pipeline-smart-nudge">
                      <div>
                        <p className="text-sm font-semibold" style={{ color: '#7c3aed' }}>
                          ⚡ Smart Suggestion
                        </p>
                        <p className="text-xs mt-0.5" style={{ color: '#6d28d9' }}>
                          {hasNoTask
                            ? 'No follow-up task scheduled.'
                            : `Deal inactive for ${staleDays} days.`}{' '}
                          Create a follow-up in 3 days?
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="pipeline-nudge-btn pipeline-nudge-primary"
                          onClick={() => openFollowUpComposer(focusedDeal, 'quick')}
                        >
                          Quick Create
                        </button>
                        <button
                          type="button"
                          className="pipeline-nudge-btn"
                          onClick={() => openFollowUpComposer(focusedDeal, 'custom')}
                        >
                          Custom
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {/* Collapsible timeline */}
              {timelineOpen && (
                <div className="pipeline-timeline">
                  {focusTimeline.map((item) => (
                    <article key={item.id} className="pipeline-timeline-item">
                      <span className="pipeline-timeline-dot" />
                      <div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                          {item.label}
                        </p>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                          {item.detail} · {formatDate(item.timestamp)}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action / fetch error */}
          {(actionError || error) && (
            <p
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              style={{ marginTop: 12 }}
            >
              {actionError || error}
            </p>
          )}

          {/* Pipeline board */}
          {loading ? (
            <div style={{ padding: '12px 0', marginTop: 12 }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={`pipeline-skel-${i}`}
                  className="crm-skeleton"
                  style={{ height: 48, borderRadius: 8, marginBottom: 8 }}
                />
              ))}
            </div>
          ) : (
            <div style={{ marginTop: 12 }}>
              <PipelineBoard
                columns={boardColumns}
                resolveOrganizationName={resolveOrganizationName}
                resolveOwnerName={resolveOwnerName}
                onStageChange={handleStageChange}
                getOverdueDays={getOverdueDays}
                getStaleDays={getStaleDays}
                onEmail={(deal) => setEmailDeal(deal)}
                onEdit={(deal) => openEditOpportunity(deal)}
                onOpenDeal={openDealDetails}
                onAddDeal={openQuickAdd}
                onCompanyClick={openCompanyDetails}
              />
            </div>
          )}
        </div>
      ) : (
        /* ── List View ──────────────────────────────────────────────────── */
        <div className="crm-list-layout crm-list-layout-deals">
          {/* ── Filter sidebar ─────────────────────────────────────────── */}
          <div className="crm-filter-panel crm-filter-panel-deals">
            <div className="crm-filter-header">Filter Deals by</div>

            {/* Stage filter section */}
            <div className="crm-filter-section">
              <button
                type="button"
                className="crm-filter-section-header"
                onClick={() => setFilterStageOpen((v) => !v)}
              >
                <span>Stage</span>
                {filterStageOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {filterStageOpen && (
                <div className="crm-filter-section-body">
                  <button
                    type="button"
                    className={`crm-filter-item${stageFilter === 'All' ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setStageFilter('All')}
                  >
                    <span className="crm-filter-item-dot" />
                    All Stages
                  </button>
                  {opportunityStages.map((stage) => (
                    <button
                      key={stage}
                      type="button"
                      className={`crm-filter-item${stageFilter === stage ? ' crm-filter-item-active' : ''}`}
                      onClick={() => setStageFilter(stage)}
                    >
                      <span className="crm-filter-item-dot" />
                      {stage}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Owner filter section */}
            <div className="crm-filter-section">
              <button
                type="button"
                className="crm-filter-section-header"
                onClick={() => setFilterOwnerOpen((v) => !v)}
              >
                <span>Owner</span>
                {filterOwnerOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {filterOwnerOpen && (
                <div className="crm-filter-section-body">
                  <button
                    type="button"
                    className={`crm-filter-item${ownerFilter === 'All' ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setOwnerFilter('All')}
                  >
                    <span className="crm-filter-item-dot" />
                    All Owners
                  </button>
                  {users.map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      className={`crm-filter-item${ownerFilter === user.id ? ' crm-filter-item-active' : ''}`}
                      onClick={() => setOwnerFilter(user.id)}
                    >
                      <span className="crm-filter-item-dot" />
                      {user.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Company filter section */}
            <div className="crm-filter-section">
              <button
                type="button"
                className="crm-filter-section-header"
                onClick={() => setFilterCompanyOpen((v) => !v)}
              >
                <span>Company</span>
                {filterCompanyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {filterCompanyOpen && (
                <div className="crm-filter-section-body">
                  <button
                    type="button"
                    className={`crm-filter-item${companyFilter === 'All' ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setCompanyFilter('All')}
                  >
                    <span className="crm-filter-item-dot" />
                    All Companies
                  </button>
                  <button
                    type="button"
                    className={`crm-filter-item${companyFilter === 'Unassigned' ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setCompanyFilter('Unassigned')}
                  >
                    <span className="crm-filter-item-dot" />
                    Unassigned
                  </button>
                  {organizations.map((org) => (
                    <button
                      key={org.id}
                      type="button"
                      className={`crm-filter-item${companyFilter === org.id ? ' crm-filter-item-active' : ''}`}
                      onClick={() => setCompanyFilter(org.id)}
                    >
                      <span className="crm-filter-item-dot" />
                      {org.organizationName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── Main content area ───────────────────────────────────────── */}
          <div className="crm-list-content crm-list-content-deals">
            {/* Toolbar */}
            <div className="crm-list-toolbar crm-deals-toolbar">
              <div className="crm-list-toolbar-left crm-deals-toolbar-primary">
                <span className="crm-records-count">
                  <strong>{listOpportunities.length}</strong>{' '}
                  {listOpportunities.length === 1 ? 'deal' : 'deals'}
                </span>
                <input
                  type="text"
                  className="crm-search-field"
                  placeholder="Search deals…"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
              </div>
              <div className="crm-list-toolbar-right crm-deals-toolbar-secondary">
                {hasListFilters ? (
                  <button
                    type="button"
                    className="crm-btn-actions"
                    onClick={() => {
                      setStageFilter('All');
                      setOwnerFilter('All');
                      setCompanyFilter('All');
                      setListSearch('');
                    }}
                  >
                    Clear Filters
                  </button>
                ) : null}
                {selectedVisibleCount > 0 && (
                  <button type="button" className="crm-btn-actions crm-deals-selection-badge">
                    {selectedVisibleCount} selected
                  </button>
                )}
                <button
                  type="button"
                  className="crm-btn-create"
                  onClick={() => openQuickAdd(opportunityStages[0])}
                >
                  + New Deal
                </button>
              </div>
            </div>

            {/* Action / fetch error */}
            {(actionError || error) && (
              <p
                style={{
                  margin: '0 0 8px',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontSize: 13,
                }}
              >
                {actionError || error}
              </p>
            )}

            {/* Table */}
            <div className="crm-table-wrap">
              {loading ? (
                <div style={{ padding: '12px 16px' }}>
                  {Array.from({ length: 7 }).map((_, i) => (
                    <div
                      key={`list-skel-${i}`}
                      className="crm-skeleton"
                      style={{ marginBottom: 8 }}
                    />
                  ))}
                </div>
              ) : (
                <table className="crm-table">
                  <thead>
                    <tr>
                      <th className="crm-col-check">
                        <input
                          type="checkbox"
                          className="crm-table-checkbox"
                          checked={allSelected}
                          onChange={toggleAll}
                        />
                      </th>
                      <th>Deal Name</th>
                      <th>Customer</th>
                      <th>Company</th>
                      <th>Value</th>
                      <th>Stage</th>
                      <th>Owner</th>
                      <th>Expected Close</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listOpportunities.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="crm-table-empty">
                          <HumorousEmptyState
                            title="No deals found"
                            subtitle={
                              stageFilter !== 'All' || ownerFilter !== 'All' || companyFilter !== 'All' || listSearch.trim()
                                ? 'No deal survived this filter combo.'
                                : 'You have not opened any deals yet. Your pipeline is suspiciously calm.'
                            }
                            note={
                              stageFilter !== 'All' || ownerFilter !== 'All' || companyFilter !== 'All' || listSearch.trim()
                                ? 'Try resetting filters to bring back the chaos.'
                                : 'Create a deal and give your forecast something to do.'
                            }
                          />
                        </td>
                      </tr>
                    ) : (
                      listOpportunities.map((opportunity) => {
                        const prospect = resolveProspect(opportunity.customerId);
                        const prospectName = prospect
                          ? `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || '—'
                          : '—';
                        const isUpdating = updatingStageId === opportunity.id;
                        const overdueDays = getOverdueDays(opportunity);
                        const staleDays = getStaleDays(opportunity);
                        const rowAccentClass = getRowAccent(opportunity, overdueDays, staleDays);
                        const tone = stageTone[opportunity.stage];
                        const badgeColorClass = stageBadgeColorMap[tone] || 'crm-badge-gray';

                        return (
                          <tr
                            key={opportunity.id}
                            className={`${rowAccentClass}${wonPulseId === opportunity.id ? ' celebrate-glow' : ''}`}
                          >
                            <td className="crm-col-check">
                              <input
                                type="checkbox"
                                className="crm-table-checkbox"
                                checked={selectedRows.has(opportunity.id)}
                                onChange={() => toggleRow(opportunity.id)}
                                onClick={(e) => e.stopPropagation()}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="crm-table-name-link"
                                onClick={() => openDealDetails(opportunity)}
                              >
                                {opportunity.opportunityName}
                              </button>
                            </td>
                            <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>{prospectName}</td>
                            <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
                              {opportunity.organization ? (
                                <button
                                  type="button"
                                  className="crm-table-name-link"
                                  style={{ border: 'none', background: 'none', padding: 0, fontSize: 13 }}
                                  onClick={() => openCompanyDetails(opportunity.organization)}
                                >
                                  {resolveOrganizationName(opportunity.organization)}
                                </button>
                              ) : (
                                <span style={{ opacity: 0.5 }}>-</span>
                              )}
                            </td>
                            <td style={{ color: 'var(--ink)', fontSize: 13, fontWeight: 600 }}>
                              {formatCurrencyINR(opportunity.value)}
                            </td>
                            <td>
                              <span className={`crm-badge ${badgeColorClass}`}>
                                {opportunity.stage}
                              </span>
                            </td>
                            <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
                              {resolveOwnerName(opportunity.assignedOwner)}
                            </td>
                            <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
                              {formatDate(opportunity.expectedCloseDate)}
                            </td>
                            <td>
                              <div className="crm-table-actions">
                                <button
                                  type="button"
                                  className="crm-table-action-btn crm-table-action-btn-view"
                                  title="View deal"
                                  onClick={() => openDealDetails(opportunity)}
                                  disabled={isUpdating}
                                >
                                  <Eye size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="crm-table-action-btn crm-table-action-btn-email"
                                  title="Send email"
                                  onClick={() => setEmailDeal(opportunity)}
                                  disabled={isUpdating}
                                >
                                  <Mail size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="crm-table-action-btn crm-table-action-btn-edit"
                                  title="Edit deal"
                                  onClick={() => openEditOpportunity(opportunity)}
                                  disabled={isUpdating}
                                >
                                  <Pencil size={13} />
                                </button>
                                {canDeleteDeal && (
                                  <button
                                    type="button"
                                    className="crm-table-action-btn crm-table-action-btn-delete"
                                    title="Delete deal"
                                    onClick={() => removeDeal(opportunity)}
                                    disabled={isUpdating}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modals ────────────────────────────────────────────────────────── */}

      {emailDeal ? (
        <EmailComposerModal
          onClose={() => setEmailDeal(null)}
          defaultTo={emailDealProspect?.email || ''}
          defaultSubject={`Re: ${emailDeal.opportunityName}`}
          relatedProspectId={emailDealProspect?.id || null}
          relatedProspectName={emailDealProspectName}
          aiContext={{
            customerName: emailDealProspectName || 'Customer',
            dealStage: emailDeal.stage || 'Discussion',
            product: emailDeal.opportunityName || 'KlyroCRM solution',
            lastInteraction: emailDealLastInteraction,
            tone: ['Proposal', 'Negotiation'].includes(emailDeal.stage)
              ? 'proposal reminder'
              : 'professional',
          }}
        />
      ) : null}

      {selectedCompany ? (
        <CompanyDetailsOverlay
          company={selectedCompany}
          users={users}
          prospects={prospects}
          opportunities={opportunities}
          tasks={tasks}
          activities={activities}
          onClose={() => setCompanyDetailsId('')}
        />
      ) : null}

      {selectedDeal ? (
        <DealDetailsOverlay
          deal={selectedDeal}
          opportunities={opportunities}
          organizations={organizations}
          users={users}
          tasks={tasks}
          activities={activities}
          prospects={prospects}
          onClose={() => setSelectedDealId('')}
          onEdit={(deal) => {
            setSelectedDealId('');
            openEditOpportunity(deal);
          }}
        />
      ) : null}

      {followUpComposer ? (
        <div className="modal-overlay" onClick={closeFollowUpComposer}>
          <div className="modal-box max-w-lg" onClick={(event) => event.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-6"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                  New Follow-up
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                  {followUpComposer.mode === 'quick' ? 'Quick create' : 'Custom'} for
                  {' '}
                  <strong>{followUpDeal?.opportunityName || 'selected deal'}</strong>
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={closeFollowUpComposer}
                disabled={followUpSaving}
              >
                Close
              </button>
            </div>

            <form onSubmit={submitFollowUp} className="space-y-4 p-6">
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Task Title *
                </div>
                <input
                  className="field"
                  value={followUpForm.title}
                  onChange={(event) =>
                    setFollowUpForm((prev) => ({ ...prev, title: event.target.value }))
                  }
                  placeholder="Call customer to move deal forward"
                  required
                />
              </div>

              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Related Customer
                </div>
                <select
                  className="field"
                  value={followUpForm.relatedPersonId}
                  onChange={(event) =>
                    setFollowUpForm((prev) => ({ ...prev, relatedPersonId: event.target.value }))
                  }
                >
                  <option value="">- Select customer -</option>
                  {prospects.map((prospect) => (
                    <option key={prospect.id} value={prospect.id}>
                      {prospect.firstName} {prospect.lastName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div
                    className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Due Date
                  </div>
                  <input
                    className="field"
                    type="date"
                    value={followUpForm.dueDate}
                    onChange={(event) =>
                      setFollowUpForm((prev) => ({ ...prev, dueDate: event.target.value }))
                    }
                  />
                </div>
                <div>
                  <div
                    className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Priority
                  </div>
                  <select
                    className="field"
                    value={followUpForm.priority}
                    onChange={(event) =>
                      setFollowUpForm((prev) => ({ ...prev, priority: event.target.value }))
                    }
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>

              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Repeat
                </div>
                <select
                  className="field"
                  value={followUpForm.repeat}
                  onChange={(event) =>
                    setFollowUpForm((prev) => ({ ...prev, repeat: event.target.value }))
                  }
                >
                  {FOLLOW_UP_REPEAT_OPTIONS.map((repeatOption) => (
                    <option key={repeatOption} value={repeatOption}>
                      {repeatOption}
                    </option>
                  ))}
                </select>
              </div>

              {followUpError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {followUpError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={closeFollowUpComposer}
                  disabled={followUpSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary min-w-32" disabled={followUpSaving}>
                  {followUpSaving ? 'Creating...' : 'Create Follow-up'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editingDeal ? (
        <div className="modal-overlay" onClick={() => !savingEdit && setEditingDeal(null)}>
          <div className="modal-box" onClick={(event) => event.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-6"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Edit Deal
              </h3>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => setEditingDeal(null)}
                disabled={savingEdit}
              >
                Close
              </button>
            </div>
            <form onSubmit={submitDealEdit} className="space-y-4 p-6">
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Deal Title
                </div>
                <input
                  className="field"
                  value={editForm.title}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, title: event.target.value }))
                  }
                  required
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Value
                </div>
                <input
                  className="field"
                  type="number"
                  min="0"
                  value={editForm.value}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, value: event.target.value }))
                  }
                  required
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Expected Close Date
                </div>
                <input
                  className="field"
                  type="date"
                  value={editForm.expectedCloseDate}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, expectedCloseDate: event.target.value }))
                  }
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Assigned To
                </div>
                <AssigneePicker
                  users={users}
                  value={editForm.ownerId}
                  onChange={(ownerId) => setEditForm((prev) => ({ ...prev, ownerId }))}
                  placeholder="Select sales owner"
                />
              </div>
              {actionError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {actionError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingDeal(null)}
                  disabled={savingEdit}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Quick-add deal modal */}
      {quickAddStage && (
        <div
          className="modal-overlay"
          onClick={() => !quickAddSaving && setQuickAddStage(null)}
        >
          <div className="modal-box max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-5"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                  New Deal
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                  Stage: <strong>{quickAddStage}</strong>
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-xs"
                onClick={() => setQuickAddStage(null)}
                disabled={quickAddSaving}
              >
                ✕
              </button>
            </div>
            <form onSubmit={submitQuickAdd} className="space-y-3 p-6">
              <div>
                <div
                  className="mb-1 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Deal Title *
                </div>
                <input
                  className="field"
                  placeholder="Acme Annual Plan"
                  value={quickAddForm.title}
                  onChange={(e) => setQuickAddForm((p) => ({ ...p, title: e.target.value }))}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div
                    className="mb-1 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Value (INR)
                  </div>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    placeholder="50000"
                    value={quickAddForm.value}
                    onChange={(e) => setQuickAddForm((p) => ({ ...p, value: e.target.value }))}
                  />
                </div>
                <div>
                  <div
                    className="mb-1 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Close Date
                  </div>
                  <input
                    className="field"
                    type="date"
                    value={quickAddForm.expectedCloseDate}
                    onChange={(e) =>
                      setQuickAddForm((p) => ({ ...p, expectedCloseDate: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div>
                <div
                  className="mb-1 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Customer
                </div>
                <select
                  className="field"
                  value={quickAddForm.personId}
                  onChange={(e) => {
                    const personId = e.target.value;
                    const person = prospects.find((p) => p.id === personId);
                    setQuickAddForm((prev) => ({
                      ...prev,
                      personId,
                      companyId: person?.organizationIds?.[0] || '',
                    }));
                  }}
                >
                  <option value="">— optional —</option>
                  {prospects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div
                  className="mb-1 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Company
                </div>
                <select
                  className="field"
                  value={quickAddForm.companyId}
                  onChange={(e) =>
                    setQuickAddForm((prev) => ({ ...prev, companyId: e.target.value }))
                  }
                >
                  <option value="">— optional —</option>
                  {organizations.map((organization) => (
                    <option key={organization.id} value={organization.id}>
                      {organization.organizationName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div
                  className="mb-1 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Assigned To
                </div>
                <AssigneePicker
                  users={users}
                  value={quickAddForm.ownerId}
                  onChange={(ownerId) =>
                    setQuickAddForm((prev) => ({ ...prev, ownerId }))
                  }
                  placeholder="Select sales owner"
                />
              </div>

              {quickAddError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {quickAddError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setQuickAddStage(null)}
                  disabled={quickAddSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary min-w-28"
                  disabled={quickAddSaving}
                >
                  {quickAddSaving ? 'Adding…' : 'Add Deal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Closed-lost reason modal */}
      {lossDraft ? (
        <div className="modal-overlay">
          <div className="modal-box max-w-md p-5">
            <h3 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
              Mark Deal as Closed Lost
            </h3>
            <p className="mt-1 text-sm" style={{ color: 'var(--ink-muted)' }}>
              Select a lost reason to continue.
            </p>
            <label
              className="mt-4 block text-sm font-medium"
              style={{ color: 'var(--ink)' }}
            >
              Lost Reason
            </label>
            <select
              className="field mt-2"
              value={lossReason}
              onChange={(event) => setLossReason(event.target.value)}
              required
            >
              {lostReasonOptions.map((reason) => (
                <option key={reason}>{reason}</option>
              ))}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setLossDraft(null);
                  setLossReason('Price');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={confirmLostStage}
                disabled={loading}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
