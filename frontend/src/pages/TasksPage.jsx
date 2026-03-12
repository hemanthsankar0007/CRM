import { Check, ChevronDown, Crown, Lock, Mail, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import AssigneePicker from '../components/AssigneePicker';
import EmailComposerModal from '../components/EmailComposerModal';
import HumorousEmptyState from '../components/HumorousEmptyState';
import TaskDetailsOverlay from '../components/TaskDetailsOverlay';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { formatDate, getDaysPastDue, isSameDay } from '../utils/formatters';

// Crown and Lock are kept for potential premium-gating elsewhere
void Crown;
void Lock;

const taskTypes = ['Follow-up', 'Call', 'Meeting', 'Email', 'Note', 'Reminder'];

export default function TasksPage() {
  usePageTitle('Tasks');
  const {
    tasks,
    prospects,
    users,
    organizations,
    opportunities,
    activities,
    addFollowUp,
    completeTask,
    deleteTask,
    updateTask,
    loading,
    error,
  } = useData();
  const { organization } = useAuth();
  const [searchParams] = useSearchParams();
  const isPremium = organization?.plan === 'Premium';
  const focusMode = searchParams.get('focus');

  // ── Core modal / form state ───────────────────────────────────────
  const [showAddTask, setShowAddTask] = useState(false);
  const [form, setForm] = useState({
    taskTitle: '',
    taskType: 'Follow-up',
    relatedProspect: '',
    dueDate: new Date().toISOString().slice(0, 10),
    assignedTo: '',
    priority: 'Medium',
    repeat: 'None',
  });
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [emailTask, setEmailTask] = useState(null);
  const [editingTask, setEditingTask] = useState(null);
  const [editForm, setEditForm] = useState({ taskTitle: '', dueDate: '', priority: 'Medium' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [celebrateTaskId, setCelebrateTaskId] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState('');

  // ── Filter / search state ─────────────────────────────────────────
  const [taskStatusFilter, setTaskStatusFilter] = useState('All');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('All');
  const [taskTypeFilter, setTaskTypeFilter] = useState('All');
  const [taskSearch, setTaskSearch] = useState('');
  const [filterStatusOpen, setFilterStatusOpen] = useState(true);
  const [filterPriorityOpen, setFilterPriorityOpen] = useState(true);
  const [filterTypeOpen, setFilterTypeOpen] = useState(false);

  // ── Derived data (useMemo) ────────────────────────────────────────
  const dueTodayOpen = useMemo(
    () => tasks.filter((task) => isSameDay(task.dueDate) && task.status !== 'Completed'),
    [tasks],
  );
  const dueTodayCompleted = useMemo(
    () => tasks.filter((task) => isSameDay(task.dueDate) && task.status === 'Completed'),
    [tasks],
  );
  const overdueTasks = useMemo(
    () => tasks.filter((task) => task.status !== 'Completed' && getDaysPastDue(task.dueDate) > 0),
    [tasks],
  );
  const todayTasks = useMemo(
    () => tasks.filter((task) => isSameDay(task.dueDate)),
    [tasks],
  );
  const upcomingTasks = useMemo(
    () => tasks.filter((task) => !isSameDay(task.dueDate) && getDaysPastDue(task.dueDate) <= 0),
    [tasks],
  );
  const visibleTasks = useMemo(() => {
    if (focusMode === 'overdue') return overdueTasks;
    return tasks;
  }, [focusMode, overdueTasks, tasks]);

  const todayTarget = Math.max(7, dueTodayOpen.length + dueTodayCompleted.length);
  const progressRatio = Math.min(1, dueTodayCompleted.length / Math.max(1, todayTarget));

  // Filtered task list (applied on top of visibleTasks)
  const filteredTasks = visibleTasks.filter((task) => {
    if (taskStatusFilter !== 'All' && task.status !== taskStatusFilter) return false;
    if (taskPriorityFilter !== 'All' && task.priority !== taskPriorityFilter) return false;
    if (taskTypeFilter !== 'All' && task.taskType !== taskTypeFilter) return false;
    if (taskSearch && !(task.taskTitle || '').toLowerCase().includes(taskSearch.toLowerCase())) return false;
    return true;
  });

  const hasTaskFiltersActive = Boolean(
    taskSearch || taskStatusFilter !== 'All' || taskPriorityFilter !== 'All' || taskTypeFilter !== 'All',
  );

  // ── Helpers ───────────────────────────────────────────────────────
  const resolveProspect = (prospectId) => prospects.find((p) => p.id === prospectId);
  const resolveProspectName = (prospectId) => {
    const p = resolveProspect(prospectId);
    return p ? `${p.firstName} ${p.lastName}` : '-';
  };
  const resolveUserName = (userId) => users.find((u) => u.id === userId)?.name || 'Unassigned';
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) || null;

  const getStatusBadgeClass = (task) => {
    if (task.status === 'Completed') return 'crm-badge crm-badge-green';
    if (task.status === 'In Progress') return 'crm-badge crm-badge-amber';
    if (getDaysPastDue(task.dueDate) > 0) return 'crm-badge crm-badge-red';
    return 'crm-badge crm-badge-blue';
  };

  const getPriorityBadgeClass = (priority) => {
    if (priority === 'High') return 'crm-badge crm-badge-red';
    if (priority === 'Medium') return 'crm-badge crm-badge-amber';
    return 'crm-badge crm-badge-gray';
  };

  // ── Handlers ─────────────────────────────────────────────────────
  const addTask = async (event) => {
    event.preventDefault();
    setActionError('');
    setSubmitting(true);
    try {
      await addFollowUp({
        taskTitle: form.taskTitle,
        taskType: form.taskType,
        relatedProspect: form.relatedProspect || null,
        dueDate: form.dueDate,
        assignedTo: form.assignedTo || users[0]?.id,
        priority: form.priority,
        repeat: form.repeat,
      });
      setForm((prev) => ({ ...prev, taskTitle: '', repeat: 'None' }));
      setShowAddTask(false);
    } catch (addError) {
      setActionError(addError instanceof Error ? addError.message : 'Could not add task');
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplete = async (taskId) => {
    setActionError('');
    try {
      await completeTask(taskId);
      setCelebrateTaskId(taskId);
      window.setTimeout(() => setCelebrateTaskId(''), 900);
    } catch (completeError) {
      setActionError(completeError instanceof Error ? completeError.message : 'Could not update task');
    }
  };

  const handleDelete = async (taskId) => {
    setActionError('');
    try {
      await deleteTask(taskId);
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not delete task');
    }
  };

  const openEditTask = (task) => {
    setEditingTask(task);
    setEditForm({ taskTitle: task.taskTitle || '', dueDate: task.dueDate || '', priority: task.priority || 'Medium' });
    setActionError('');
  };

  const submitTaskEdit = async (event) => {
    event.preventDefault();
    if (!editingTask || !editForm.taskTitle.trim() || !editForm.dueDate) return;
    setActionError('');
    setSavingEdit(true);
    try {
      await updateTask(editingTask.id, {
        taskTitle: editForm.taskTitle.trim(),
        dueDate: editForm.dueDate,
        priority: editForm.priority,
      });
      setEditingTask(null);
    } catch (editError) {
      setActionError(editError instanceof Error ? editError.message : 'Could not update task');
    } finally {
      setSavingEdit(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────
  return (
    <>
      {/* Progress bar strip at top */}
      <div style={{ background: '#fff', borderBottom: '1px solid #e0e3e8', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 16 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#556070', whiteSpace: 'nowrap' }}>
          Today: {dueTodayCompleted.length} / {todayTarget} completed
        </span>
        <div style={{ flex: 1, height: 6, background: '#ebeef2', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${progressRatio * 100}%`, background: '#1565c0', borderRadius: 4, transition: 'width 0.7s' }} />
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#9aa3af' }}>{Math.round(progressRatio * 100)}%</span>
        {overdueTasks.length > 0 && (
          <span style={{ fontSize: 11, fontWeight: 600, color: '#c62828', background: '#ffebee', borderRadius: 4, padding: '2px 8px' }}>
            {overdueTasks.length} overdue
          </span>
        )}
      </div>

      {(actionError || error) && (
        <div className="px-4 pt-2">
          <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{actionError || error}</p>
        </div>
      )}

      <div className="crm-list-layout">
        {/* ── Filter Panel ────────────────────────────────────────── */}
        <div className="crm-filter-panel">
          <div className="crm-filter-header">Filter Tasks by</div>

          {/* Status */}
          <div className="crm-filter-section">
            <button
              type="button"
              className="crm-filter-section-header"
              onClick={() => setFilterStatusOpen((v) => !v)}
            >
              <span>Status</span>
              <ChevronDown
                size={13}
                style={{
                  transform: filterStatusOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s',
                }}
              />
            </button>
            {filterStatusOpen && (
              <div className="crm-filter-section-body">
                {[
                  { label: 'All', dot: '#9aa3af' },
                  { label: 'Open', dot: '#1565c0' },
                  { label: 'In Progress', dot: '#f57f17' },
                  { label: 'Completed', dot: '#2e7d32' },
                ].map(({ label, dot }) => (
                  <button
                    key={label}
                    type="button"
                    className={`crm-filter-item${taskStatusFilter === label ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setTaskStatusFilter(label)}
                  >
                    <span className="crm-filter-item-dot" style={{ background: dot, marginRight: 8 }} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Priority */}
          <div className="crm-filter-section">
            <button
              type="button"
              className="crm-filter-section-header"
              onClick={() => setFilterPriorityOpen((v) => !v)}
            >
              <span>Priority</span>
              <ChevronDown
                size={13}
                style={{
                  transform: filterPriorityOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s',
                }}
              />
            </button>
            {filterPriorityOpen && (
              <div className="crm-filter-section-body">
                {[
                  { label: 'All', dot: '#9aa3af' },
                  { label: 'High', dot: '#c62828' },
                  { label: 'Medium', dot: '#f57f17' },
                  { label: 'Low', dot: '#556070' },
                ].map(({ label, dot }) => (
                  <button
                    key={label}
                    type="button"
                    className={`crm-filter-item${taskPriorityFilter === label ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setTaskPriorityFilter(label)}
                  >
                    <span className="crm-filter-item-dot" style={{ background: dot, marginRight: 8 }} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Task Type */}
          <div className="crm-filter-section">
            <button
              type="button"
              className="crm-filter-section-header"
              onClick={() => setFilterTypeOpen((v) => !v)}
            >
              <span>Task Type</span>
              <ChevronDown
                size={13}
                style={{
                  transform: filterTypeOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s',
                }}
              />
            </button>
            {filterTypeOpen && (
              <div className="crm-filter-section-body">
                {['All', ...taskTypes].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`crm-filter-item${taskTypeFilter === t ? ' crm-filter-item-active' : ''}`}
                    onClick={() => setTaskTypeFilter(t)}
                  >
                    <span className="crm-filter-item-dot" style={{ background: '#9aa3af', marginRight: 8 }} />
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Main content ─────────────────────────────────────────── */}
        <div className="crm-list-content">
          {/* Toolbar */}
          <div className="crm-list-toolbar">
            <div className="crm-list-toolbar-left">
              <span className="crm-records-count">
                <strong>{filteredTasks.length}</strong> task{filteredTasks.length !== 1 ? 's' : ''}
              </span>
              {focusMode === 'overdue' && (
                <Link
                  to="/tasks"
                  style={{
                    marginLeft: 12,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#1565c0',
                    textDecoration: 'underline',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Clear overdue filter
                </Link>
              )}
            </div>
            <div className="crm-list-toolbar-right">
              <input
                type="text"
                className="crm-search-field"
                placeholder="Search tasks..."
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
              />
              <button type="button" className="crm-btn-create" onClick={() => setShowAddTask(true)}>
                <Plus size={15} style={{ marginRight: 5 }} />
                Create Task
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th className="crm-col-check">
                    <input type="checkbox" className="crm-table-checkbox" />
                  </th>
                  <th>Task Title</th>
                  <th>Type</th>
                  <th>Related Contact</th>
                  <th>Due Date</th>
                  <th>Assigned To</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 7 }).map((_, i) => (
                    <tr key={`sk-${i}`}>
                      {Array.from({ length: 9 }).map((_, j) => (
                        <td key={j}>
                          <div className="crm-skeleton" style={{ width: j === 0 ? 16 : '80%' }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={9}>
                      <div className="crm-table-empty">
                        <HumorousEmptyState
                          title="No tasks found"
                          subtitle={
                            hasTaskFiltersActive
                              ? 'Your filters are so strict even procrastination could not pass.'
                              : 'You have not worked on anything yet. Time to create your first task.'
                          }
                          note={
                            hasTaskFiltersActive
                              ? 'Try widening status, priority, or task type filters.'
                              : 'Start tiny: one 10-minute task is enough to break the silence.'
                          }
                        />
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const overdueDays = task.status !== 'Completed' ? getDaysPastDue(task.dueDate) : 0;
                    const isOverdue = overdueDays > 0;
                    return (
                      <tr
                        key={task.id}
                        style={{ opacity: task.status === 'Completed' ? 0.65 : 1 }}
                        className={celebrateTaskId === task.id ? 'celebrate-glow' : ''}
                      >
                        {/* Checkbox */}
                        <td className="crm-col-check">
                          <input type="checkbox" className="crm-table-checkbox" />
                        </td>

                        {/* Task Title */}
                        <td>
                          <button
                            type="button"
                            className="crm-table-name-link"
                            style={{
                              border: 'none',
                              background: 'none',
                              padding: 0,
                              fontWeight: 600,
                              fontSize: 13,
                              color: '#1c2b3a',
                              textDecoration: task.status === 'Completed' ? 'line-through' : 'none',
                            }}
                            onClick={() => setSelectedTaskId(task.id)}
                          >
                            {task.taskTitle}
                          </button>
                          {isOverdue && (
                            <span
                              style={{
                                marginLeft: 6,
                                fontSize: 10,
                                fontWeight: 700,
                                color: '#c62828',
                                background: '#ffebee',
                                borderRadius: 3,
                                padding: '1px 5px',
                              }}
                            >
                              {overdueDays}d overdue
                            </span>
                          )}
                        </td>

                        {/* Type */}
                        <td>
                          <span className="crm-badge crm-badge-gray">{task.taskType}</span>
                        </td>

                        {/* Related Contact */}
                        <td style={{ fontSize: 13, color: '#556070' }}>
                          {resolveProspectName(task.relatedProspect)}
                        </td>

                        {/* Due Date */}
                        <td
                          style={{
                            fontSize: 12,
                            color: isOverdue ? '#c62828' : '#556070',
                            fontWeight: isOverdue ? 600 : 400,
                          }}
                        >
                          {formatDate(task.dueDate)}
                        </td>

                        {/* Assigned To */}
                        <td style={{ fontSize: 13, color: '#556070' }}>
                          <div className="crm-inline-user">
                            <AvatarBadge name={resolveUserName(task.assignedTo)} size={28} />
                            <span>{resolveUserName(task.assignedTo)}</span>
                          </div>
                        </td>

                        {/* Status */}
                        <td>
                          <span className={getStatusBadgeClass(task)}>{task.status}</span>
                        </td>

                        {/* Priority */}
                        <td>
                          <span className={getPriorityBadgeClass(task.priority)}>{task.priority}</span>
                        </td>

                        {/* Actions */}
                        <td>
                          <div className="crm-table-actions">
                            {task.status !== 'Completed' && (
                              <button
                                type="button"
                                className="crm-table-action-btn"
                                title="Mark complete"
                                onClick={() => handleComplete(task.id)}
                                disabled={loading}
                                style={{ color: '#2e7d32' }}
                              >
                                <Check size={14} />
                              </button>
                            )}
                            {task.taskType === 'Email' && task.status !== 'Completed' && (
                              <button
                                type="button"
                                className="crm-table-action-btn"
                                title="Send email"
                                onClick={() => setEmailTask(task)}
                                style={{ color: '#1565c0' }}
                              >
                                <Mail size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="crm-table-action-btn"
                              title="Edit task"
                              onClick={() => openEditTask(task)}
                              disabled={loading}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="crm-table-action-btn"
                              title="Delete task"
                              onClick={() => handleDelete(task.id)}
                              disabled={loading}
                              style={{ color: '#c62828' }}
                            >
                              <Trash2 size={14} />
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

      {/* ── Add Task Modal ─────────────────────────────────────────── */}
      {showAddTask && (
        <div className="modal-overlay" onClick={() => !submitting && setShowAddTask(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-6"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <h3 className="text-base font-bold text-slate-900">Create Task</h3>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => setShowAddTask(false)}
                disabled={submitting}
              >
                Close
              </button>
            </div>
            <form className="space-y-4 p-6" onSubmit={addTask}>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Task Title
                </label>
                <input
                  className="field"
                  placeholder="e.g. Follow up on proposal"
                  value={form.taskTitle}
                  onChange={(e) => setForm((p) => ({ ...p, taskTitle: e.target.value }))}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Type
                  </label>
                  <select
                    className="field"
                    value={form.taskType}
                    onChange={(e) => setForm((p) => ({ ...p, taskType: e.target.value }))}
                  >
                    {taskTypes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Priority
                  </label>
                  <select
                    className="field"
                    value={form.priority}
                    onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  >
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Customer
                  </label>
                  <select
                    className="field"
                    value={form.relatedProspect}
                    onChange={(e) => setForm((p) => ({ ...p, relatedProspect: e.target.value }))}
                  >
                    <option value="">— No customer —</option>
                    {prospects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.firstName} {p.lastName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Assign To
                  </label>
                  <AssigneePicker
                    users={users}
                    value={form.assignedTo}
                    onChange={(assignedTo) => setForm((p) => ({ ...p, assignedTo }))}
                    placeholder="Select team member"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Due Date
                </label>
                <input
                  type="date"
                  className="field"
                  value={form.dueDate}
                  onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowAddTask(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Email composer modal ──────────────────────────────────── */}
      {emailTask && (
        <EmailComposerModal
          onClose={() => setEmailTask(null)}
          defaultTo={resolveProspect(emailTask.relatedProspect)?.email || ''}
          defaultSubject={emailTask.taskTitle}
          relatedProspectId={emailTask.relatedProspect}
          relatedProspectName={resolveProspectName(emailTask.relatedProspect)}
        />
      )}

      {/* ── Edit task modal ───────────────────────────────────────── */}
      {editingTask && (
        <div className="modal-overlay" onClick={() => !savingEdit && setEditingTask(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-6"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <h3 className="text-base font-bold text-slate-900">Edit Task</h3>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => setEditingTask(null)}
                disabled={savingEdit}
              >
                Close
              </button>
            </div>
            <form onSubmit={submitTaskEdit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Task Title
                </label>
                <input
                  className="field"
                  value={editForm.taskTitle}
                  onChange={(e) => setEditForm((p) => ({ ...p, taskTitle: e.target.value }))}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Due Date
                  </label>
                  <input
                    className="field"
                    type="date"
                    value={editForm.dueDate}
                    onChange={(e) => setEditForm((p) => ({ ...p, dueDate: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Priority
                  </label>
                  <select
                    className="field"
                    value={editForm.priority}
                    onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingTask(null)}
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
      )}

      {selectedTask ? (
        <TaskDetailsOverlay
          task={selectedTask}
          users={users}
          prospects={prospects}
          organizations={organizations}
          opportunities={opportunities}
          activities={activities}
          onClose={() => setSelectedTaskId('')}
          onEdit={(task) => {
            setSelectedTaskId('');
            openEditTask(task);
          }}
          onDelete={handleDelete}
          onComplete={handleComplete}
        />
      ) : null}
    </>
  );
}

