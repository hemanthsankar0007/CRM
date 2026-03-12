import { CalendarClock, CircleCheck, Flag, Link2, UserRound } from 'lucide-react';
import { useMemo } from 'react';
import DetailOverlay from './DetailOverlay';
import { AvatarBadge } from './AvatarBadge';
import { formatDate, formatDateTime } from '../utils/formatters';

function buildTaskActivity(task, relatedActivities) {
  const baseline = [];
  if (task?.createdAt) {
    baseline.push({
      id: `${task.id}-created`,
      title: 'Task created',
      detail: task.taskTitle,
      timestamp: task.createdAt,
    });
  }

  baseline.push({
    id: `${task.id}-deadline`,
    title: 'Deadline set',
    detail: formatDate(task?.dueDate),
    timestamp: task?.dueDate || new Date().toISOString(),
  });

  if (task?.status === 'Completed') {
    baseline.push({
      id: `${task.id}-done`,
      title: 'Task completed',
      detail: 'Status changed to completed',
      timestamp: task?.updatedAt || new Date().toISOString(),
    });
  }

  const fromActivities = relatedActivities.map((activity) => ({
    id: activity.id,
    title: activity.type || 'Activity',
    detail: activity.message || 'Workspace activity',
    timestamp: activity.timestamp || new Date().toISOString(),
  }));

  return [...fromActivities, ...baseline].sort(
    (first, second) => new Date(second.timestamp) - new Date(first.timestamp),
  );
}

export default function TaskDetailsOverlay({
  task,
  users = [],
  prospects = [],
  opportunities = [],
  organizations = [],
  activities = [],
  onClose,
  onEdit,
  onDelete,
  onComplete,
}) {
  const details = useMemo(() => {
    if (!task) {
      return null;
    }

    const assignee = users.find((user) => user.id === task.assignedTo) || null;
    const prospect = prospects.find((item) => item.id === task.relatedProspect) || null;
    const relatedDeals = opportunities.filter(
      (deal) =>
        deal.customerId === task.relatedProspect
        || (prospect?.opportunityIds || []).includes(deal.id),
    );
    const primaryDeal = relatedDeals[0] || null;
    const companyId = primaryDeal?.organization || prospect?.organizationIds?.[0] || null;
    const company =
      organizations.find((organization) => organization.id === companyId) || null;
    const relatedActivity = activities.filter(
      (activity) => activity.prospectId && activity.prospectId === task.relatedProspect,
    );

    return {
      assignee,
      prospect,
      primaryDeal,
      company,
      history: buildTaskActivity(task, relatedActivity),
    };
  }, [task, users, prospects, opportunities, organizations, activities]);

  if (!task || !details) {
    return null;
  }

  const description = task.description
    || `Follow-up task for ${details.prospect ? `${details.prospect.firstName} ${details.prospect.lastName}`.trim() : 'pipeline work item'}.`;

  return (
    <DetailOverlay
      isOpen={Boolean(task)}
      onClose={onClose}
      title={task.taskTitle}
      subtitle={`${task.taskType} · ${task.status}`}
      actions={
        <>
          {task.status !== 'Completed' ? (
            <button type="button" className="btn-secondary" onClick={() => onComplete?.(task.id)}>
              <CircleCheck size={14} />
              Complete
            </button>
          ) : null}
          <button type="button" className="btn-secondary" onClick={() => onEdit?.(task)}>
            Edit
          </button>
          <button type="button" className="btn-secondary" onClick={() => onDelete?.(task.id)}>
            Delete
          </button>
        </>
      }
      width={980}
    >
      <section className="crm-metric-grid">
        <article className="crm-metric-card">
          <span>Status</span>
          <strong>{task.status}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Priority</span>
          <strong>{task.priority}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Deadline</span>
          <strong>{formatDate(task.dueDate)}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Type</span>
          <strong>{task.taskType}</strong>
        </article>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>Task Description</h3>
          <p className="crm-activity-sub">{description}</p>

          <div className="crm-list-stack">
            <div className="crm-list-item">
              <p className="crm-activity-title">
                <UserRound size={14} />
                Assigned Employee
              </p>
              <div className="crm-inline-user">
                <AvatarBadge
                  name={details.assignee?.name || 'Unassigned'}
                  size={34}
                />
                <div>
                  <p className="crm-list-item-title">
                    {details.assignee?.name || 'Unassigned'}
                  </p>
                  <p className="crm-list-item-sub">{details.assignee?.email || 'No email'}</p>
                </div>
              </div>
            </div>

            <div className="crm-list-item">
              <p className="crm-activity-title">
                <Link2 size={14} />
                Related Deal / Company
              </p>
              <p className="crm-list-item-sub">
                {details.primaryDeal?.opportunityName || 'No linked deal'}
              </p>
              <p className="crm-list-item-sub">
                {details.company?.organizationName || 'No linked company'}
              </p>
            </div>

            <div className="crm-list-item">
              <p className="crm-activity-title">
                <Flag size={14} />
                Related Contact
              </p>
              <p className="crm-list-item-sub">
                {details.prospect
                  ? `${details.prospect.firstName} ${details.prospect.lastName}`.trim()
                  : 'No linked contact'}
              </p>
            </div>
          </div>
        </article>

        <article className="crm-overlay-card">
          <h3>Activity History</h3>
          <div className="crm-activity-list">
            {details.history.map((item) => (
              <div key={item.id} className="crm-activity-item">
                <p className="crm-activity-title">{item.title}</p>
                <p className="crm-activity-sub">{item.detail}</p>
                <p className="crm-activity-sub">{formatDateTime(item.timestamp)}</p>
              </div>
            ))}
            {!details.history.length ? (
              <p className="crm-activity-sub">No activity history for this task yet.</p>
            ) : null}
          </div>

          <div className="crm-list-item mt-3">
            <p className="crm-activity-title">
              <CalendarClock size={14} />
              Schedule Summary
            </p>
            <p className="crm-list-item-sub">Due on {formatDate(task.dueDate)}</p>
            <p className="crm-list-item-sub">Repeat rule: {task.repeat || 'None'}</p>
          </div>
        </article>
      </section>
    </DetailOverlay>
  );
}
