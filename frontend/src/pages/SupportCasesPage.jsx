import { ChevronDown, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import HumorousEmptyState from '../components/HumorousEmptyState';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';

const priorityTone = {
  High: 'danger',
  Medium: 'warning',
  Low: 'default',
};

const statusTone = {
  Open: 'info',
  'In Progress': 'warning',
  Resolved: 'success',
  Closed: 'default',
};

function getRowAccent(caseItem) {
  if (caseItem.priority === 'High') return 'row-accent-overdue';
  if (caseItem.status === 'In Progress') return 'row-accent-stale';
  if (caseItem.status === 'Resolved') return 'row-accent-active';
  return 'row-accent-neutral';
}

export default function SupportCasesPage() {
  usePageTitle('Support Cases');
  const { supportCases, prospects, users, updateSupportCase, error } = useData();
  const [actionError, setActionError] = useState('');
  const [editingCase, setEditingCase] = useState(null);
  const [editForm, setEditForm] = useState({ caseTitle: '', priority: 'Medium', status: 'Open' });
  const [savingEdit, setSavingEdit] = useState(false);

  // filter/search state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [filterSysOpen, setFilterSysOpen] = useState(true);
  const [filterFieldsOpen, setFilterFieldsOpen] = useState(true);

  const filteredCases = useMemo(() => {
    return supportCases.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && c.priority !== priorityFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const name = (c.caseTitle || '').toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [supportCases, statusFilter, priorityFilter, search]);

  const resolveProspectName = (prospectId) => {
    const prospect = prospects.find((item) => item.id === prospectId);
    return prospect ? `${prospect.firstName} ${prospect.lastName}` : 'Unknown Contact';
  };

  const resolveOwnerName = (ownerId) => users.find((user) => user.id === ownerId)?.name || 'Unassigned';

  const openEditCase = (caseItem) => {
    setEditingCase(caseItem);
    setEditForm({
      caseTitle: caseItem.caseTitle || '',
      priority: caseItem.priority || 'Medium',
      status: caseItem.status || 'Open',
    });
    setActionError('');
  };

  const submitCaseEdit = async (event) => {
    event.preventDefault();
    if (!editingCase || !editForm.caseTitle.trim()) {
      return;
    }

    setActionError('');
    setSavingEdit(true);
    try {
      await updateSupportCase(editingCase.id, {
        caseTitle: editForm.caseTitle.trim(),
        priority: editForm.priority,
        status: editForm.status,
      });
      setEditingCase(null);
    } catch (editError) {
      setActionError(editError instanceof Error ? editError.message : 'Could not update support case');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <>
      <div className="crm-list-layout">
        {/* ── Filter Panel ─────────────────────────────────────── */}
        <div className="crm-filter-panel">
          <div className="crm-filter-header">Filter Cases by</div>

          <div className="crm-filter-section">
            <button type="button" className="crm-filter-section-header" onClick={() => setFilterSysOpen((v) => !v)}>
              Status
              <span style={{ fontSize: 10 }}>{filterSysOpen ? '▲' : '▼'}</span>
            </button>
            {filterSysOpen && (
              <div className="crm-filter-section-body">
                {['All', 'Open', 'In Progress', 'Resolved', 'Closed'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`crm-filter-item ${statusFilter === s ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setStatusFilter(s)}
                  >
                    <span className="crm-filter-item-dot" />
                    {s === 'All' ? 'All Statuses' : s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="crm-filter-section">
            <button type="button" className="crm-filter-section-header" onClick={() => setFilterFieldsOpen((v) => !v)}>
              Priority
              <span style={{ fontSize: 10 }}>{filterFieldsOpen ? '▲' : '▼'}</span>
            </button>
            {filterFieldsOpen && (
              <div className="crm-filter-section-body">
                {['All', 'High', 'Medium', 'Low'].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`crm-filter-item ${priorityFilter === p ? 'crm-filter-item-active' : ''}`}
                    onClick={() => setPriorityFilter(p)}
                  >
                    <span className="crm-filter-item-dot" />
                    {p === 'All' ? 'All Priorities' : p}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── List Content ──────────────────────────────────────── */}
        <div className="crm-list-content">
          <div className="crm-list-toolbar">
            <div className="crm-list-toolbar-left">
              <span className="crm-records-count">Total Records <strong>{filteredCases.length}</strong></span>
            </div>
            <div className="crm-list-toolbar-right">
              <input
                type="search"
                className="crm-search-field"
                placeholder="Search cases..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="button" className="crm-btn-actions">
                Actions <ChevronDown size={12} />
              </button>
            </div>
          </div>

          {(actionError || error) && (
            <div className="px-4 pt-2">
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{actionError || error}</p>
            </div>
          )}

          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th className="crm-col-check"><input type="checkbox" className="crm-table-checkbox" /></th>
                  <th>Case Title</th>
                  <th>Related Contact</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assigned Owner</th>
                  <th style={{ textAlign: 'right', width: 80 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {!filteredCases.length ? (
                  <tr>
                    <td colSpan={7} className="crm-table-empty">
                      <HumorousEmptyState
                        title="No support cases found"
                        subtitle="Either your product is flawless or customers are being mysteriously polite."
                        note="Try adjusting filters to check older cases."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredCases.map((caseItem) => {
                    const priorityClass = caseItem.priority === 'High' ? 'crm-badge-red' : caseItem.priority === 'Medium' ? 'crm-badge-amber' : 'crm-badge-gray';
                    const statusClass = caseItem.status === 'Resolved' ? 'crm-badge-green' : caseItem.status === 'In Progress' ? 'crm-badge-amber' : caseItem.status === 'Closed' ? 'crm-badge-gray' : 'crm-badge-blue';
                    return (
                      <tr key={caseItem.id}>
                        <td className="crm-col-check"><input type="checkbox" className="crm-table-checkbox" /></td>
                        <td style={{ fontWeight: 600, color: '#1c2b3a' }}>{caseItem.caseTitle}</td>
                        <td style={{ color: '#556070' }}>{resolveProspectName(caseItem.relatedProspect)}</td>
                        <td><span className={`crm-badge ${priorityClass}`}>{caseItem.priority}</span></td>
                        <td><span className={`crm-badge ${statusClass}`}>{caseItem.status}</span></td>
                        <td style={{ color: '#556070' }}>{resolveOwnerName(caseItem.assignedOwner)}</td>
                        <td>
                          <div className="crm-table-actions" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="crm-table-action-btn"
                              title="Edit case"
                              onClick={() => openEditCase(caseItem)}
                            >
                              <Pencil size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {editingCase && (
        <div className="modal-overlay" onClick={() => !savingEdit && setEditingCase(null)}>
          <div className="modal-box" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between px-6 pb-4 pt-6" style={{ borderBottom: '1px solid var(--card-border)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Edit Support Case
              </h3>
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setEditingCase(null)} disabled={savingEdit}>
                Close
              </button>
            </div>
            <form onSubmit={submitCaseEdit} className="space-y-4 p-6">
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Case Title</div>
                <input className="field" value={editForm.caseTitle} onChange={(event) => setEditForm((prev) => ({ ...prev, caseTitle: event.target.value }))} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Priority</div>
                  <select className="field" value={editForm.priority} onChange={(event) => setEditForm((prev) => ({ ...prev, priority: event.target.value }))}>
                    <option>Low</option><option>Medium</option><option>High</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Status</div>
                  <select className="field" value={editForm.status} onChange={(event) => setEditForm((prev) => ({ ...prev, status: event.target.value }))}>
                    <option>Open</option><option>In Progress</option><option>Resolved</option><option>Closed</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setEditingCase(null)} disabled={savingEdit}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
