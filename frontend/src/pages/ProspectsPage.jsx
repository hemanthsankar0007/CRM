import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Filter,
  GitMerge,
  MoreHorizontal,
  Pencil,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import AddEntityModal from '../components/AddEntityModal';
import CustomerImportModal from '../components/CustomerImportModal';
import CustomerProfileOverlay from '../components/CustomerProfileOverlay';
import HumorousEmptyState from '../components/HumorousEmptyState';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { getDaysPastDue, getDaysSince } from '../utils/formatters';

const COLUMN_PREF_KEY = 'klyrocrm_customers_columns_v1';
const LEGACY_COLUMN_PREF_KEYS = ['salesos_customers_columns_v1', 'launchos_customers_columns_v1'];

const defaultColumnVisibility = {
  company: true,
  owner: true,
  createdDate: true,
  lastActivity: true,
  status: true,
};

const filterFields = [
  { value: 'owner', label: 'Owner' },
  { value: 'company', label: 'Company' },
  { value: 'status', label: 'Status' },
  { value: 'dealStage', label: 'Deal Stage' },
  { value: 'createdDate', label: 'Created Date' },
  { value: 'lastActivityDate', label: 'Last Activity Date' },
  { value: 'dealValue', label: 'Deal Value' },
  { value: 'hasOverdueTask', label: 'Has Overdue Task' },
];

const operatorOptions = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'not equals' },
  { value: 'contains', label: 'contains' },
  { value: 'before', label: 'before' },
  { value: 'after', label: 'after' },
  { value: 'greater_than', label: 'greater than' },
  { value: 'less_than', label: 'less than' },
];

const sortOptions = [
  { value: 'lastActivityDate:desc', label: 'Last Activity (Newest)' },
  { value: 'lastActivityDate:asc', label: 'Last Activity (Oldest)' },
  { value: 'createdDate:desc', label: 'Created Date (Newest)' },
  { value: 'createdDate:asc', label: 'Created Date (Oldest)' },
  { value: 'name:asc', label: 'Name (A-Z)' },
  { value: 'name:desc', label: 'Name (Z-A)' },
  { value: 'status:asc', label: 'Status (A-Z)' },
];

const statusOptions = ['All', 'New', 'Engaged', 'Converted', 'Lost'];
const editableStatusOptions = ['New', 'Engaged', 'Converted', 'Lost'];
const dealStageOptions = ['all', 'Discovery', 'Discussion', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost'];
const COUNTRY_DIAL_CODES = [
  { code: '+1', label: 'United States (+1)' },
  { code: '+44', label: 'United Kingdom (+44)' },
  { code: '+91', label: 'India (+91)' },
  { code: '+61', label: 'Australia (+61)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'UAE (+971)' },
];

function splitPhoneNumber(value) {
  const raw = String(value || '').trim();
  if (!raw) return { countryCode: '+1', number: '' };
  const match = raw.match(/^(\+\d{1,4})\s*(.*)$/);
  if (!match) return { countryCode: '+1', number: raw };
  return { countryCode: match[1], number: match[2] || '' };
}

function composePhoneNumber(countryCode, phoneLocal) {
  const local = String(phoneLocal || '').trim();
  if (!local) return '';
  const prefix = String(countryCode || '').trim();
  return prefix ? `${prefix} ${local}` : local;
}

function mapLeadStatusToUpdates(status) {
  if (status === 'Converted') {
    return { journeyStage: 'Won', leadState: 'Converted' };
  }
  if (status === 'Lost') {
    return { journeyStage: 'Lost', leadState: 'Disqualified' };
  }
  if (status === 'Engaged') {
    return { journeyStage: 'Engaged', leadState: 'Open' };
  }
  return { journeyStage: 'New', leadState: 'Open' };
}

function newFilterCondition(field = 'owner') {
  return {
    id: `cond_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    field,
    operator: 'equals',
    value: '',
  };
}

function getStatusLabel(prospect) {
  if (prospect.leadState === 'Converted' || prospect.journeyStage === 'Won') return 'Converted';
  if (prospect.journeyStage === 'Lost' || prospect.leadState === 'Disqualified') return 'Lost';
  if (
    prospect.journeyStage === 'Engaged' ||
    prospect.journeyStage === 'Qualified' ||
    prospect.journeyStage === 'Proposal Sent'
  ) {
    return 'Engaged';
  }
  return 'New';
}

function parseDateValue(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function toLower(value) {
  return String(value || '').toLowerCase();
}

function compareValues(first, second, direction) {
  const multiplier = direction === 'asc' ? 1 : -1;
  if (first === null || first === undefined) return second === null || second === undefined ? 0 : 1;
  if (second === null || second === undefined) return -1;

  if (typeof first === 'number' && typeof second === 'number') {
    return (first - second) * multiplier;
  }

  const firstDate = parseDateValue(first);
  const secondDate = parseDateValue(second);
  if (firstDate && secondDate) {
    return (firstDate.getTime() - secondDate.getTime()) * multiplier;
  }

  return String(first).localeCompare(String(second)) * multiplier;
}

function evaluateAdvancedCondition(row, condition) {
  const { field, operator, value } = condition;
  const fieldValue =
    field === 'owner'
      ? row.ownerName
      : field === 'company'
        ? row.companyName
        : field === 'status'
          ? row.statusLabel
          : field === 'dealStage'
            ? row.dealStage
            : field === 'createdDate'
              ? row.createdDate
              : field === 'lastActivityDate'
                ? row.lastActivityDate
                : field === 'dealValue'
                  ? row.dealValue
                  : row.hasOverdueTask;

  if (field === 'hasOverdueTask') {
    const expected = value === 'true';
    if (operator === 'not_equals') return Boolean(fieldValue) !== expected;
    return Boolean(fieldValue) === expected;
  }

  if (!value && operator !== 'not_equals') return true;

  if (field === 'dealValue') {
    const numericValue = Number(value);
    if (Number.isNaN(numericValue)) return true;
    const rowNumber = Number(fieldValue || 0);
    if (operator === 'equals') return rowNumber === numericValue;
    if (operator === 'not_equals') return rowNumber !== numericValue;
    if (operator === 'greater_than') return rowNumber > numericValue;
    if (operator === 'less_than') return rowNumber < numericValue;
    return true;
  }

  if (field === 'createdDate' || field === 'lastActivityDate') {
    const rowDate = parseDateValue(fieldValue);
    const filterDate = parseDateValue(value);
    if (!filterDate) return true;
    if (!rowDate) return operator === 'not_equals';
    const rowTime = rowDate.setHours(0, 0, 0, 0);
    const filterTime = filterDate.setHours(0, 0, 0, 0);
    if (operator === 'equals') return rowTime === filterTime;
    if (operator === 'not_equals') return rowTime !== filterTime;
    if (operator === 'before' || operator === 'less_than') return rowTime < filterTime;
    if (operator === 'after' || operator === 'greater_than') return rowTime > filterTime;
    return true;
  }

  const rowText = toLower(fieldValue);
  const filterText = toLower(value);
  if (operator === 'equals') return rowText === filterText;
  if (operator === 'not_equals') return rowText !== filterText;
  if (operator === 'contains') return rowText.includes(filterText);
  return true;
}

function getLastActivitySignal(lastActivityDate) {
  if (!lastActivityDate) return { dotClass: 'bg-slate-300', text: 'No activity' };
  const daysSince = getDaysSince(lastActivityDate);
  if (daysSince <= 1) return { dotClass: 'bg-emerald-500', text: 'Today' };
  if (daysSince <= 3) return { dotClass: 'bg-sky-400', text: `${daysSince}d ago` };
  if (daysSince <= 7) return { dotClass: 'bg-amber-400', text: `${daysSince}d ago` };
  return { dotClass: 'bg-rose-400', text: `${daysSince}d ago` };
}

function getRowAccentClass(row) {
  if (row.hasOverdueTask) return 'row-accent-overdue';
  if (row.hasActiveDeal) return 'row-accent-active';
  if (row.statusLabel === 'Lost') return 'row-accent-stale';
  return 'row-accent-neutral';
}

export default function ProspectsPage() {
  usePageTitle('Customers');
  const {
    prospects,
    users,
    organizations,
    opportunities,
    tasks,
    activities,
    addPerson,
    refreshData,
    updateProspect,
    updateOpportunityStage,
    deleteProspect,
    loading,
    error,
  } = useData();
  const { user: currentUser } = useAuth();
  const canDeleteLead = currentUser?.role === 'Admin';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dealStageFilter, setDealStageFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [hasActiveDeal, setHasActiveDeal] = useState(false);
  const [overdueFollowUp, setOverdueFollowUp] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: 'lastActivityDate', direction: 'desc' });
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedDraft, setAdvancedDraft] = useState([newFilterCondition()]);
  const [appliedAdvancedFilters, setAppliedAdvancedFilters] = useState([]);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const [editingProspect, setEditingProspect] = useState(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phoneCountry: '+1',
    phoneLocal: '',
    jobRole: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState('');
  const [updatingOwnerId, setUpdatingOwnerId] = useState('');
  const [updatingDealStageId, setUpdatingDealStageId] = useState('');
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [dataActionsOpen, setDataActionsOpen] = useState(false);
  const [rowActionMenuId, setRowActionMenuId] = useState('');
  const [selectedProspectId, setSelectedProspectId] = useState('');
  const columnsMenuRef = useRef(null);
  const [columnVisibility, setColumnVisibility] = useState(() => {
    try {
      const saved =
        localStorage.getItem(COLUMN_PREF_KEY)
        || LEGACY_COLUMN_PREF_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
      if (!saved) return defaultColumnVisibility;
      const parsed = JSON.parse(saved);
      return { ...defaultColumnVisibility, ...parsed };
    } catch {
      return defaultColumnVisibility;
    }
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim().toLowerCase()), 240);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    localStorage.setItem(COLUMN_PREF_KEY, JSON.stringify(columnVisibility));
    LEGACY_COLUMN_PREF_KEYS.forEach((key) => localStorage.removeItem(key));
  }, [columnVisibility]);

  useEffect(() => {
    if (!columnsOpen) {
      return undefined;
    }
    const onPointerDown = (event) => {
      if (!columnsMenuRef.current?.contains(event.target)) {
        setColumnsOpen(false);
      }
    };
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        setColumnsOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, [columnsOpen]);

  useEffect(() => {
    if (!dataActionsOpen && !rowActionMenuId) {
      return undefined;
    }

    const onPointerDown = (event) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      if (event.target.closest('.crm-toolbar-menu-data')) {
        return;
      }

      if (event.target.closest('.crm-row-actions-menu')) {
        return;
      }

      setDataActionsOpen(false);
      setRowActionMenuId('');
    };

    const onEscape = (event) => {
      if (event.key !== 'Escape') {
        return;
      }
      setDataActionsOpen(false);
      setRowActionMenuId('');
    };

    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, [dataActionsOpen, rowActionMenuId]);

  const ownerOptions = useMemo(() => users.map((user) => ({ id: user.id, label: user.name })), [users]);
  const companyOptions = useMemo(
    () => organizations.map((company) => ({ id: company.id, label: company.organizationName })),
    [organizations],
  );

  const rows = useMemo(() => {
    const activityByProspect = new Map();
    activities.forEach((activity) => {
      if (!activity.prospectId || !activity.timestamp) return;
      const current = activityByProspect.get(activity.prospectId);
      if (!current || new Date(activity.timestamp) > new Date(current)) {
        activityByProspect.set(activity.prospectId, activity.timestamp);
      }
    });

    const ownerById = new Map(users.map((user) => [user.id, user.name]));
    const companyById = new Map(organizations.map((company) => [company.id, company.organizationName]));
    const dealsById = new Map(opportunities.map((deal) => [deal.id, deal]));

    return prospects.map((prospect) => {
      const companyNames = (prospect.organizationIds || []).map((companyId) => companyById.get(companyId)).filter(Boolean);
      const primaryCompanyId = prospect.organizationIds?.[0] || '';
      const primaryCompanyName = companyNames[0] || 'Unassigned';
      const ownerName = ownerById.get(prospect.ownerId) || 'Unassigned';
      const linkedDeals = (prospect.opportunityIds || []).map((dealId) => dealsById.get(dealId)).filter(Boolean);
      const linkedActiveDeals = linkedDeals.filter((deal) => deal.stage !== 'Closed Won' && deal.stage !== 'Closed Lost');
      const primaryDeal = linkedActiveDeals[0] || linkedDeals[0] || null;
      const dealStage = primaryDeal?.stage || '-';
      const dealValue = linkedDeals.reduce((sum, deal) => sum + Number(deal.value || 0), 0);
      const hasOverdueTask = tasks.some(
        (task) => task.relatedProspect === prospect.id && task.status !== 'Completed' && getDaysPastDue(task.dueDate) > 0,
      );
      const fullName = `${prospect.firstName} ${prospect.lastName}`.trim();
      const lastActivityDate = activityByProspect.get(prospect.id) || prospect.updatedAt || prospect.createdAt || null;

      return {
        id: prospect.id,
        name: fullName,
        email: prospect.email,
        ownerId: prospect.ownerId,
        ownerName,
        companyId: primaryCompanyId,
        companyName: primaryCompanyName,
        companyNames,
        statusLabel: getStatusLabel(prospect),
        dealStage,
        primaryDealId: primaryDeal?.id || '',
        primaryDealName: primaryDeal?.opportunityName || primaryCompanyName,
        hasActiveDeal: linkedActiveDeals.length > 0,
        hasOverdueTask,
        followUpDueDate: prospect.followUpDueDate,
        createdDate: prospect.createdAt,
        lastActivityDate,
        dealValue,
        score: prospect.score || 0,
        prospect,
      };
    });
  }, [activities, organizations, opportunities, prospects, tasks, users]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (debouncedSearch) {
        const searchTarget = `${row.name} ${row.email} ${row.companyNames.join(' ')}`.toLowerCase();
        if (!searchTarget.includes(debouncedSearch)) return false;
      }
      if (ownerFilter !== 'all' && row.ownerId !== ownerFilter) return false;
      if (statusFilter !== 'All' && row.statusLabel !== statusFilter) return false;
      if (dealStageFilter !== 'all' && row.dealStage !== dealStageFilter) return false;
      if (companyFilter !== 'all' && row.companyId !== companyFilter) return false;
      if (hasActiveDeal && !row.hasActiveDeal) return false;
      if (overdueFollowUp && getDaysPastDue(row.followUpDueDate) === 0) return false;

      if (appliedAdvancedFilters.length) {
        for (const condition of appliedAdvancedFilters) {
          if (!evaluateAdvancedCondition(row, condition)) return false;
        }
      }
      return true;
    });
  }, [
    rows,
    debouncedSearch,
    ownerFilter,
    statusFilter,
    dealStageFilter,
    companyFilter,
    hasActiveDeal,
    overdueFollowUp,
    appliedAdvancedFilters,
  ]);

  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((first, second) => {
      const key = sortConfig.key;
      const firstValue =
        key === 'name'
          ? first.name
          : key === 'email'
            ? first.email
            : key === 'company'
              ? first.companyName
              : key === 'owner'
                ? first.ownerName
                : key === 'status'
                  ? first.statusLabel
                  : key === 'dealStage'
                    ? first.dealStage
                    : key === 'createdDate'
                      ? first.createdDate
                      : key === 'lastActivityDate'
                        ? first.lastActivityDate
                        : first.name;

      const secondValue =
        key === 'name'
          ? second.name
          : key === 'email'
            ? second.email
            : key === 'company'
              ? second.companyName
              : key === 'owner'
                ? second.ownerName
                : key === 'status'
                  ? second.statusLabel
                  : key === 'dealStage'
                    ? second.dealStage
                    : key === 'createdDate'
                      ? second.createdDate
                      : key === 'lastActivityDate'
                        ? second.lastActivityDate
                        : second.name;

      return compareValues(firstValue, secondValue, sortConfig.direction);
    });
  }, [filteredRows, sortConfig]);

  const totalCount = sortedRows.length;
  const leadStatusSummary = useMemo(() => {
    const summary = {
      New: 0,
      Engaged: 0,
      Converted: 0,
      Lost: 0,
    };
    filteredRows.forEach((row) => {
      if (summary[row.statusLabel] !== undefined) {
        summary[row.statusLabel] += 1;
      }
    });
    return summary;
  }, [filteredRows]);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const visibleColumnCount = useMemo(() => {
    let count = 5; // checkbox, name, email, deal stage, actions
    if (columnVisibility.company) count += 1;
    if (columnVisibility.status) count += 1;
    if (columnVisibility.owner) count += 1;
    if (columnVisibility.lastActivity) count += 1;
    return count;
  }, [columnVisibility]);

  useEffect(() => {
    setPage(1);
  }, [
    debouncedSearch,
    ownerFilter,
    statusFilter,
    dealStageFilter,
    companyFilter,
    hasActiveDeal,
    overdueFollowUp,
    appliedAdvancedFilters,
    pageSize,
  ]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    setRowActionMenuId('');
  }, [page, pageSize]);

  const pageRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, page, pageSize]);

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setOwnerFilter('all');
    setStatusFilter('All');
    setDealStageFilter('all');
    setCompanyFilter('all');
    setHasActiveDeal(false);
    setOverdueFollowUp(false);
    setAppliedAdvancedFilters([]);
    setAdvancedDraft([newFilterCondition()]);
    setSortConfig({ key: 'lastActivityDate', direction: 'desc' });
  };

  const handleSortClick = (key) => {
    setSortConfig((previous) => {
      if (previous.key === key) {
        return { key, direction: previous.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const getSortIcon = (key) => {
    if (sortConfig.key !== key) return <ArrowUpDown size={13} />;
    return sortConfig.direction === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />;
  };

  const openEditProspect = (prospectRow) => {
    const prospect = prospectRow.prospect;
    const parsedPhone = splitPhoneNumber(prospect.phoneNumber);
    setEditingProspect(prospect);
    setEditForm({
      fullName: `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim(),
      phoneCountry: parsedPhone.countryCode,
      phoneLocal: parsedPhone.number,
      jobRole: prospect.jobRole || '',
    });
    setActionError('');
  };

  const submitProspectEdit = async (event) => {
    event.preventDefault();
    if (!editingProspect) return;

    const [firstName, ...rest] = editForm.fullName.trim().split(' ').filter(Boolean);
    if (!firstName) {
      setActionError('Full name is required');
      return;
    }

    setActionError('');
    setSavingEdit(true);
    try {
      await updateProspect(editingProspect.id, {
        firstName,
        lastName: rest.join(' ') || editingProspect.lastName || 'Customer',
        phoneNumber: composePhoneNumber(editForm.phoneCountry, editForm.phoneLocal),
        jobRole: editForm.jobRole.trim(),
      });
      setEditingProspect(null);
    } catch (editError) {
      setActionError(editError instanceof Error ? editError.message : 'Could not update customer');
    } finally {
      setSavingEdit(false);
    }
  };

  const updateProspectStatus = async (row, nextStatus) => {
    if (!row?.id || !nextStatus || nextStatus === row.statusLabel) {
      return;
    }

    setActionError('');
    setUpdatingStatusId(row.id);
    try {
      await updateProspect(row.id, mapLeadStatusToUpdates(nextStatus));
    } catch (statusError) {
      setActionError(statusError instanceof Error ? statusError.message : 'Could not update lead status');
    } finally {
      setUpdatingStatusId('');
    }
  };

  const updateProspectOwner = async (row, nextOwnerId) => {
    if (!row?.id || nextOwnerId === row.ownerId) {
      return;
    }

    setActionError('');
    setUpdatingOwnerId(row.id);
    try {
      await updateProspect(row.id, { ownerId: nextOwnerId || null });
    } catch (ownerError) {
      setActionError(ownerError instanceof Error ? ownerError.message : 'Could not update lead owner');
    } finally {
      setUpdatingOwnerId('');
    }
  };

  const updateDealStage = async (row, nextStage) => {
    if (!row?.primaryDealId || !nextStage || nextStage === row.dealStage) {
      return;
    }

    setActionError('');
    setUpdatingDealStageId(row.id);
    try {
      await updateOpportunityStage(row.primaryDealId, nextStage);
    } catch (dealError) {
      setActionError(dealError instanceof Error ? dealError.message : 'Could not update deal stage');
    } finally {
      setUpdatingDealStageId('');
    }
  };

  const removeLead = async (row) => {
    if (!canDeleteLead || !row?.id) {
      return;
    }
    const confirmed = window.confirm(`Delete lead "${row.name}"? This action cannot be undone.`);
    if (!confirmed) {
      return;
    }
    setActionError('');
    try {
      await deleteProspect(row.id);
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not delete lead');
    }
  };

  const updateAdvancedCondition = (conditionId, updates) => {
    setAdvancedDraft((previous) =>
      previous.map((condition) =>
        condition.id === conditionId
          ? {
              ...condition,
              ...updates,
            }
          : condition,
      ),
    );
  };

  const removeAdvancedCondition = (conditionId) => {
    setAdvancedDraft((previous) => previous.filter((condition) => condition.id !== conditionId));
  };

  const [filterSysOpen, setFilterSysOpen] = useState(true);
  const [filterFieldsOpen, setFilterFieldsOpen] = useState(true);
  const [selectedRows, setSelectedRows] = useState(new Set());
  const selectedRowsList = rows.filter((row) => selectedRows.has(row.id));
  const selectedCount = selectedRowsList.length;
  const selectedProspect =
    prospects.find((item) => item.id === selectedProspectId)
    || null;
  const allPageRowsSelected = pageRows.length > 0 && pageRows.every((row) => selectedRows.has(row.id));

  const toggleRowSelect = (id) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedRows((previous) => {
      const next = new Set(previous);
      const pageIds = pageRows.map((row) => row.id);
      const pageFullySelected = pageIds.every((id) => next.has(id));

      if (pageFullySelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }

      return next;
    });
  };

  const exportVisibleRows = () => {
    const headers = ['Name', 'Email', 'Phone', 'Company', 'Status', 'Owner'];
    const lines = sortedRows.map((row) => [
      `"${String(row.name || '').replace(/"/g, '""')}"`,
      `"${String(row.email || '').replace(/"/g, '""')}"`,
      `"${String(row.prospect?.phoneNumber || '').replace(/"/g, '""')}"`,
      `"${String(row.companyName || '').replace(/"/g, '""')}"`,
      `"${String(row.statusLabel || '').replace(/"/g, '""')}"`,
      `"${String(row.ownerName || '').replace(/"/g, '""')}"`,
    ].join(','));
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `customers-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const openSelectedForEdit = () => {
    const first = selectedRowsList[0];
    if (!first) {
      setActionError('Select at least one customer to edit.');
      return;
    }
    openEditProspect(first);
  };

  const removeSelectedCustomers = async () => {
    if (!canDeleteLead) {
      setActionError('Only admins can delete customers.');
      return;
    }
    if (!selectedRowsList.length) {
      setActionError('Select at least one customer to delete.');
      return;
    }
    const confirmed = window.confirm(`Delete ${selectedRowsList.length} selected customer(s)?`);
    if (!confirmed) {
      return;
    }
    setActionError('');
    try {
      for (const row of selectedRowsList) {
        // Intentional sequential deletion to preserve existing mutation flow.
        // eslint-disable-next-line no-await-in-loop
        await deleteProspect(row.id);
      }
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not delete customers');
      return;
    }
    setSelectedRows(new Set());
  };

  const mergeSelectedCustomers = () => {
    if (selectedRowsList.length < 2) {
      setActionError('Select at least two customers to merge.');
      return;
    }
    setActionError(
      'Merge workflow is staged in UI. Backend merge endpoint is not available yet.',
    );
  };

  const importCustomers = async (rowsToImport) => {
    if (!Array.isArray(rowsToImport) || !rowsToImport.length) {
      return;
    }
    setActionError('');
    for (const row of rowsToImport) {
      // Keep imports resilient when backend is incomplete by using default placeholders.
      // eslint-disable-next-line no-await-in-loop
      await addPerson({
        fullName: row.fullName || 'Imported Customer',
        email: row.email || '',
        phone: row.phone || '',
        companyName: row.companyName || '',
        status: row.status || 'New',
        source: row.source || 'Other',
        skipRefresh: true,
      });
    }
    await refreshData();
  };

  return (
    <>
      {(actionError || error) && (
        <div className="px-4 pt-3">
          <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {actionError || error}
          </p>
        </div>
      )}

      <div className="crm-list-layout crm-list-layout-leads">
        {/* ── Left Filter Panel ────────────────────────────────────── */}
        <div className="crm-filter-panel crm-filter-panel-leads">
          <div className="crm-filter-header">Filter Leads by</div>

          {/* System Defined Filters */}
          <div className="crm-filter-section">
            <button
              type="button"
              className="crm-filter-section-header"
              onClick={() => setFilterSysOpen((v) => !v)}
            >
              <span>Saved Filters</span>
              {filterSysOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {filterSysOpen && (
              <div className="crm-filter-section-body">
                {statusOptions.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`crm-filter-item ${statusFilter === status ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setStatusFilter(status)}
                  >
                    <span className="crm-filter-item-dot" />
                    {status === 'All' ? 'All Leads' : `${status} Leads`}
                  </button>
                ))}
                <button
                  type="button"
                  className={`crm-filter-item ${hasActiveDeal ? 'crm-filter-item-active' : ''}`}
                  onClick={() => setHasActiveDeal((v) => !v)}
                >
                  <span className="crm-filter-item-dot" />
                  Has Active Deal
                </button>
                <button
                  type="button"
                  className={`crm-filter-item ${overdueFollowUp ? 'crm-filter-item-active' : ''}`}
                  onClick={() => setOverdueFollowUp((v) => !v)}
                >
                  <span className="crm-filter-item-dot" />
                  Overdue Follow-up
                </button>
              </div>
            )}
          </div>

          {/* Filter By Fields */}
          <div className="crm-filter-section">
            <button
              type="button"
              className="crm-filter-section-header"
              onClick={() => setFilterFieldsOpen((v) => !v)}
            >
              <span>Field Filters</span>
              {filterFieldsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {filterFieldsOpen && (
              <div className="crm-filter-section-body">
                <div className="crm-leads-filter-label">
                  Owner
                </div>
                <button
                  type="button"
                  className={`crm-filter-item ${ownerFilter === 'all' ? 'crm-filter-item-active' : ''}`}
                  onClick={() => setOwnerFilter('all')}
                >
                  <span className="crm-filter-item-dot" />
                  All Owners
                </button>
                {ownerOptions.map((owner) => (
                  <button
                    key={owner.id}
                    type="button"
                    className={`crm-filter-item ${ownerFilter === owner.id ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setOwnerFilter(owner.id)}
                  >
                    <span className="crm-filter-item-dot" />
                    {owner.label}
                  </button>
                ))}

                <div className="crm-leads-filter-label">
                  Deal Stage
                </div>
                {dealStageOptions.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    className={`crm-filter-item ${dealStageFilter === stage ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setDealStageFilter(stage)}
                  >
                    <span className="crm-filter-item-dot" />
                    {stage === 'all' ? 'Any Stage' : stage}
                  </button>
                ))}

                <div className="crm-leads-filter-label">
                  Company
                </div>
                <button
                  type="button"
                  className={`crm-filter-item ${companyFilter === 'all' ? 'crm-filter-item-active' : ''}`}
                  onClick={() => setCompanyFilter('all')}
                >
                  <span className="crm-filter-item-dot" />
                  All Companies
                </button>
                {companyOptions.map((company) => (
                  <button
                    key={company.id}
                    type="button"
                    className={`crm-filter-item ${companyFilter === company.id ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setCompanyFilter(company.id)}
                  >
                    <span className="crm-filter-item-dot" />
                    {company.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Clear filters */}
          {(statusFilter !== 'All'
            || ownerFilter !== 'all'
            || dealStageFilter !== 'all'
            || companyFilter !== 'all'
            || hasActiveDeal
            || overdueFollowUp
            || appliedAdvancedFilters.length > 0) && (
            <div className="crm-leads-filter-clear-wrap">
              <button
                type="button"
                onClick={clearFilters}
                className="crm-leads-filter-clear"
              >
                Clear All Filters
              </button>
            </div>
          )}
        </div>

        {/* ── List Content ─────────────────────────────────────────── */}
        <div className="crm-list-content crm-list-content-leads">
          {/* Toolbar */}
          <div className="crm-list-toolbar crm-leads-toolbar">
            <div className="crm-list-toolbar-left">
              <span className="crm-records-count">
                <strong>{totalCount}</strong> {totalCount === 1 ? 'lead' : 'leads'}
              </span>
              <div className="crm-leads-status-strip" aria-label="Lead status breakdown">
                <span className="crm-leads-status-pill crm-leads-status-pill-new">New {leadStatusSummary.New}</span>
                <span className="crm-leads-status-pill crm-leads-status-pill-engaged">Engaged {leadStatusSummary.Engaged}</span>
                <span className="crm-leads-status-pill crm-leads-status-pill-converted">Converted {leadStatusSummary.Converted}</span>
                <span className="crm-leads-status-pill crm-leads-status-pill-lost">Lost {leadStatusSummary.Lost}</span>
              </div>
              {selectedCount > 0 && (
                <span className="crm-badge crm-badge-amber crm-leads-selected-badge">
                  {selectedCount} selected
                </span>
              )}
              {appliedAdvancedFilters.length > 0 && (
                <span className="crm-badge crm-badge-blue" style={{ fontSize: 11 }}>
                  {appliedAdvancedFilters.length} advanced filter{appliedAdvancedFilters.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="crm-list-toolbar-right crm-leads-toolbar-right">
              <div className="crm-leads-toolbar-controls crm-leads-toolbar-controls-secondary">
                <input
                  type="search"
                  className="crm-search-field"
                  placeholder="Search leads..."
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
                <select
                  className="crm-per-page-select"
                  value={`${sortConfig.key}:${sortConfig.direction}`}
                  onChange={(event) => {
                    const [key, direction] = event.target.value.split(':');
                    setSortConfig({ key, direction });
                  }}
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      Sort: {option.label}
                    </option>
                  ))}
                </select>
                <select
                  className="crm-per-page-select"
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
                <button
                  type="button"
                  className="crm-btn-actions"
                  onClick={() => setAdvancedOpen(true)}
                >
                  <Filter size={12} /> Filters
                </button>
              </div>

              <button type="button" className="crm-btn-create crm-leads-primary-action" onClick={() => setShowCreateCustomer(true)}>
                <UserPlus size={13} /> Add Lead
              </button>

              <div className="crm-leads-toolbar-actions crm-leads-toolbar-bulk">
                <button type="button" className="crm-btn-actions" onClick={openSelectedForEdit} disabled={!selectedCount}>
                  <Pencil size={13} /> Edit
                </button>
                <button type="button" className="crm-btn-actions" onClick={removeSelectedCustomers} disabled={!selectedCount}>
                  <Trash2 size={13} /> Delete
                </button>
                <button
                  type="button"
                  className="crm-btn-actions"
                  onClick={mergeSelectedCustomers}
                  disabled={selectedCount < 2}
                >
                  <GitMerge size={13} /> Merge
                </button>
              </div>

              <div className="crm-toolbar-menu crm-toolbar-menu-data">
                <button
                  type="button"
                  className="crm-btn-actions"
                  onClick={() => setDataActionsOpen((previous) => !previous)}
                  aria-expanded={dataActionsOpen}
                >
                  Data Actions <ChevronDown size={13} />
                </button>
                {dataActionsOpen && (
                  <div className="crm-toolbar-menu-popover">
                    <button
                      type="button"
                      className="crm-toolbar-menu-item"
                      onClick={() => {
                        exportVisibleRows();
                        setDataActionsOpen(false);
                      }}
                    >
                      <Download size={13} /> Export Leads
                    </button>
                    <button
                      type="button"
                      className="crm-toolbar-menu-item"
                      onClick={() => {
                        setShowImportModal(true);
                        setDataActionsOpen(false);
                      }}
                    >
                      <Upload size={13} /> Import Leads
                    </button>
                  </div>
                )}
              </div>

              <div className="crm-toolbar-menu" ref={columnsMenuRef}>
                <button
                  type="button"
                  className="crm-btn-actions"
                  onClick={() => setColumnsOpen((previous) => !previous)}
                  aria-expanded={columnsOpen}
                >
                  Columns <ChevronDown size={13} />
                </button>
                {columnsOpen && (
                  <div className="crm-toolbar-menu-popover crm-toolbar-columns-popover">
                    {Object.entries(columnVisibility).map(([columnKey, visible]) => (
                      <label key={columnKey} className="crm-toolbar-menu-item crm-toolbar-column-item">
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={(event) => {
                            const nextValue = event.target.checked;
                            setColumnVisibility((previous) => ({ ...previous, [columnKey]: nextValue }));
                          }}
                        />
                        <span>
                          {columnKey === 'createdDate'
                            ? 'Created Date'
                            : columnKey === 'lastActivity'
                              ? 'Last Activity'
                              : columnKey === 'company'
                                ? 'Company'
                                : columnKey === 'status'
                                  ? 'Status'
                                  : 'Lead Owner'}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th className="crm-col-check">
                    <input
                      type="checkbox"
                      className="crm-table-checkbox"
                      checked={allPageRowsSelected}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th>
                    <button
                      type="button"
                      className={`crm-th-sort ${sortConfig.key === 'name' ? 'is-active' : ''}`}
                      onClick={() => handleSortClick('name')}
                    >
                      Lead Name {getSortIcon('name')}
                    </button>
                  </th>
                  {columnVisibility.company && (
                    <th>
                      <button
                        type="button"
                        className={`crm-th-sort ${sortConfig.key === 'company' ? 'is-active' : ''}`}
                        onClick={() => handleSortClick('company')}
                      >
                        Company {getSortIcon('company')}
                      </button>
                    </th>
                  )}
                  <th>
                    <button
                      type="button"
                      className={`crm-th-sort ${sortConfig.key === 'email' ? 'is-active' : ''}`}
                      onClick={() => handleSortClick('email')}
                    >
                      Email {getSortIcon('email')}
                    </button>
                  </th>
                  {columnVisibility.status && (
                    <th>
                      <button
                        type="button"
                        className={`crm-th-sort ${sortConfig.key === 'status' ? 'is-active' : ''}`}
                        onClick={() => handleSortClick('status')}
                      >
                        Status {getSortIcon('status')}
                      </button>
                    </th>
                  )}
                  <th>
                    <button
                      type="button"
                      className={`crm-th-sort ${sortConfig.key === 'dealStage' ? 'is-active' : ''}`}
                      onClick={() => handleSortClick('dealStage')}
                    >
                      Deal Stage {getSortIcon('dealStage')}
                    </button>
                  </th>
                  {columnVisibility.owner && (
                    <th>
                      <button
                        type="button"
                        className={`crm-th-sort ${sortConfig.key === 'owner' ? 'is-active' : ''}`}
                        onClick={() => handleSortClick('owner')}
                      >
                        Lead Owner {getSortIcon('owner')}
                      </button>
                    </th>
                  )}
                  {columnVisibility.lastActivity && (
                    <th>
                      <button
                        type="button"
                        className={`crm-th-sort ${sortConfig.key === 'lastActivityDate' ? 'is-active' : ''}`}
                        onClick={() => handleSortClick('lastActivityDate')}
                      >
                        Last Activity {getSortIcon('lastActivityDate')}
                      </button>
                    </th>
                  )}
                  <th style={{ textAlign: 'right', width: 80 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={`skel-${i}`}>
                      {Array.from({ length: visibleColumnCount }).map((__, j) => (
                        <td key={j}><div className="crm-skeleton" style={{ width: j === 0 ? 14 : '80%' }} /></td>
                      ))}
                    </tr>
                  ))
                ) : !pageRows.length ? (
                  <tr>
                    <td colSpan={visibleColumnCount} className="crm-table-empty">
                      <HumorousEmptyState
                        title="No leads found"
                        subtitle={
                          totalCount === 0 && !debouncedSearch
                            ? 'You have not chased any leads yet. The pipeline is peacefully napping.'
                            : 'No leads match this search right now.'
                        }
                        note={
                          totalCount === 0 && !debouncedSearch
                            ? 'Add a lead and wake up the sales drama.'
                            : 'Try simpler keywords or loosen a filter.'
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => {
                    const { dotClass, text: activityText } = getLastActivitySignal(row.lastActivityDate);
                    const statusClass = row.statusLabel === 'Converted' ? 'crm-badge-green'
                      : row.statusLabel === 'Lost' ? 'crm-badge-red'
                      : row.statusLabel === 'Engaged' ? 'crm-badge-blue'
                      : 'crm-badge-gray';
                    return (
                      <tr key={row.id} className={getRowAccentClass(row)}>
                        <td className="crm-col-check">
                          <input
                            type="checkbox"
                            className="crm-table-checkbox"
                            checked={selectedRows.has(row.id)}
                            onChange={() => toggleRowSelect(row.id)}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="crm-table-name-link crm-table-name-link-lead"
                            onClick={() => setSelectedProspectId(row.id)}
                          >
                            {row.name}
                          </button>
                        </td>
                        {columnVisibility.company && (
                          <td style={{ color: 'var(--ink-muted)' }}>{row.companyName}</td>
                        )}
                        <td style={{ color: 'var(--ink-muted)' }}>{row.email || '—'}</td>
                        {columnVisibility.status && (
                          <td>
                            <div className="crm-status-edit-wrap">
                              <span className={`crm-badge ${statusClass}`}>{row.statusLabel}</span>
                              <select
                                className="crm-inline-select crm-inline-select-status"
                                value={row.statusLabel}
                                onClick={(event) => event.stopPropagation()}
                                onChange={(event) => updateProspectStatus(row, event.target.value)}
                                disabled={updatingStatusId === row.id}
                                title="Change lead status"
                              >
                                {editableStatusOptions.map((statusOption) => (
                                  <option key={`${row.id}-${statusOption}`} value={statusOption}>
                                    {statusOption}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        )}
                        <td>
                          {row.primaryDealId ? (
                            <select
                              className="crm-inline-select crm-inline-select-stage"
                              value={row.dealStage}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) => updateDealStage(row, event.target.value)}
                              disabled={updatingDealStageId === row.id}
                              title="Change deal stage"
                            >
                              {[row.dealStage, ...dealStageOptions.filter((stageOption) => stageOption !== 'all' && stageOption !== row.dealStage)]
                                .map((stageOption) => (
                                  <option key={`${row.id}-deal-${stageOption}`} value={stageOption}>
                                    {stageOption}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            <span className="crm-badge crm-badge-gray">No Deal</span>
                          )}
                        </td>
                        {columnVisibility.owner && (
                          <td>
                            <select
                              className="crm-inline-select crm-inline-select-owner"
                              value={row.ownerId || ''}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) => updateProspectOwner(row, event.target.value)}
                              disabled={updatingOwnerId === row.id}
                              title="Change lead owner"
                            >
                              <option value="">Unassigned</option>
                              {ownerOptions.map((owner) => (
                                <option key={`${row.id}-owner-${owner.id}`} value={owner.id}>
                                  {owner.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        {columnVisibility.lastActivity && (
                          <td>
                            <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                              <span className={`inline-block h-2 w-2 rounded-full ${dotClass}`} />
                              {activityText}
                            </span>
                          </td>
                        )}
                        <td>
                          <div className="crm-table-actions" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="crm-table-action-btn crm-table-action-btn-view"
                              title="View lead"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedProspectId(row.id);
                              }}
                            >
                              <Eye size={13} />
                            </button>

                            <div className="crm-row-actions-menu">
                              <button
                                type="button"
                                className="crm-table-action-btn crm-table-action-btn-menu"
                                title="More actions"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setRowActionMenuId((previous) => (previous === row.id ? '' : row.id));
                                }}
                                aria-expanded={rowActionMenuId === row.id}
                              >
                                <MoreHorizontal size={13} />
                              </button>

                              {rowActionMenuId === row.id && (
                                <div className="crm-row-actions-popover" onClick={(event) => event.stopPropagation()}>
                                  <button
                                    type="button"
                                    className="crm-row-action-item"
                                    onClick={() => {
                                      openEditProspect(row);
                                      setRowActionMenuId('');
                                    }}
                                  >
                                    <Pencil size={13} /> Edit Lead
                                  </button>
                                  {canDeleteLead && (
                                    <button
                                      type="button"
                                      className="crm-row-action-item is-danger"
                                      onClick={() => {
                                        removeLead(row);
                                        setRowActionMenuId('');
                                      }}
                                    >
                                      <Trash2 size={13} /> Delete Lead
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, padding: '10px 16px', background: 'var(--card)', borderTop: '1px solid var(--card-border)', fontSize: 12, color: 'var(--ink-muted)' }}>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                style={{ border: '1px solid var(--card-border)', borderRadius: 6, padding: '4px 10px', background: page === 1 ? 'var(--bg-soft)' : 'var(--card)', cursor: page === 1 ? 'default' : 'pointer', color: 'var(--ink-muted)' }}
              >
                Prev
              </button>
              <span>Page {page} of {totalPages}</span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                style={{ border: '1px solid var(--card-border)', borderRadius: 6, padding: '4px 10px', background: page === totalPages ? 'var(--bg-soft)' : 'var(--card)', cursor: page === totalPages ? 'default' : 'pointer', color: 'var(--ink-muted)' }}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {advancedOpen && (
        <>
          <button
            type="button"
            onClick={() => setAdvancedOpen(false)}
            className="fixed inset-0 z-40 bg-slate-900/30"
            aria-label="Close advanced filters"
          />
          <aside
            className="fixed inset-y-0 right-0 z-50 w-full max-w-md border-l p-5 shadow-2xl"
            style={{ background: 'var(--card)', borderColor: 'var(--card-border)' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Advanced Filters</h3>
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setAdvancedOpen(false)}>
                Close
              </button>
            </div>

            <div className="space-y-3">
              {advancedDraft.map((condition) => (
                <div key={condition.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="grid gap-2">
                    <select
                      className="field"
                      value={condition.field}
                      onChange={(event) => updateAdvancedCondition(condition.id, { field: event.target.value })}
                    >
                      {filterFields.map((field) => (
                        <option key={field.value} value={field.value}>
                          {field.label}
                        </option>
                      ))}
                    </select>

                    <select
                      className="field"
                      value={condition.operator}
                      onChange={(event) => updateAdvancedCondition(condition.id, { operator: event.target.value })}
                    >
                      {operatorOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>

                    {condition.field === 'hasOverdueTask' ? (
                      <select
                        className="field"
                        value={condition.value}
                        onChange={(event) => updateAdvancedCondition(condition.id, { value: event.target.value })}
                      >
                        <option value="">Select value</option>
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                      </select>
                    ) : condition.field === 'createdDate' || condition.field === 'lastActivityDate' ? (
                      <input
                        type="date"
                        className="field"
                        value={condition.value}
                        onChange={(event) => updateAdvancedCondition(condition.id, { value: event.target.value })}
                      />
                    ) : condition.field === 'dealValue' ? (
                      <input
                        type="number"
                        className="field"
                        placeholder="Enter value"
                        value={condition.value}
                        onChange={(event) => updateAdvancedCondition(condition.id, { value: event.target.value })}
                      />
                    ) : (
                      <input
                        type="text"
                        className="field"
                        placeholder="Value"
                        value={condition.value}
                        onChange={(event) => updateAdvancedCondition(condition.id, { value: event.target.value })}
                      />
                    )}
                  </div>

                  {advancedDraft.length > 1 && (
                    <button
                      type="button"
                      className="mt-2 text-xs font-semibold text-rose-600 hover:underline"
                      onClick={() => removeAdvancedCondition(condition.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary"
                disabled={advancedDraft.length >= 5}
                onClick={() => {
                  if (advancedDraft.length < 5) setAdvancedDraft((previous) => [...previous, newFilterCondition()]);
                }}
              >
                Add Condition
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setAdvancedDraft([newFilterCondition()]);
                  setAppliedAdvancedFilters([]);
                }}
              >
                Clear All
              </button>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setAdvancedOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const prepared = advancedDraft.filter((condition) => condition.field).slice(0, 5);
                  setAppliedAdvancedFilters(prepared);
                  setAdvancedOpen(false);
                }}
              >
                Apply Filters
              </button>
            </div>
          </aside>
        </>
      )}

      {showCreateCustomer ? (
        <AddEntityModal defaultTab="person" onClose={() => setShowCreateCustomer(false)} />
      ) : null}

      <CustomerImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImport={importCustomers}
      />

      {selectedProspect ? (
        <CustomerProfileOverlay
          prospect={selectedProspect}
          organizations={organizations}
          opportunities={opportunities}
          tasks={tasks}
          activities={activities}
          users={users}
          onClose={() => setSelectedProspectId('')}
          onEdit={(item) => {
            const row = rows.find((candidate) => candidate.id === item.id);
            if (row) {
              setSelectedProspectId('');
              openEditProspect(row);
            }
          }}
          onDelete={(item) => {
            const row = rows.find((candidate) => candidate.id === item.id);
            if (row) {
              setSelectedProspectId('');
              removeLead(row);
            }
          }}
        />
      ) : null}

      {editingProspect && (
        <div className="modal-overlay" onClick={() => !savingEdit && setEditingProspect(null)}>
          <div className="modal-box" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between px-6 pb-4 pt-6" style={{ borderBottom: '1px solid var(--card-border)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Edit Customer
              </h3>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => setEditingProspect(null)}
                disabled={savingEdit}
              >
                Close
              </button>
            </div>
            <form onSubmit={submitProspectEdit} className="space-y-4 p-6">
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Full Name
                </div>
                <input
                  className="field"
                  value={editForm.fullName}
                  onChange={(event) => setEditForm((previous) => ({ ...previous, fullName: event.target.value }))}
                  required
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Phone
                </div>
                <div className="grid grid-cols-[minmax(0,0.48fr),minmax(0,1fr)] gap-2">
                  <select
                    className="field"
                    value={editForm.phoneCountry}
                    onChange={(event) => setEditForm((previous) => ({ ...previous, phoneCountry: event.target.value }))}
                  >
                    {COUNTRY_DIAL_CODES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.label}
                      </option>
                    ))}
                  </select>
                  <input
                    className="field"
                    value={editForm.phoneLocal}
                    onChange={(event) => setEditForm((previous) => ({ ...previous, phoneLocal: event.target.value }))}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Job Role
                </div>
                <input
                  className="field"
                  value={editForm.jobRole}
                  onChange={(event) => setEditForm((previous) => ({ ...previous, jobRole: event.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setEditingProspect(null)} disabled={savingEdit}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </>
  );
}
