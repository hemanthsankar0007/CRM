import {
  Activity,
  CalendarDays,
  CalendarPlus,
  CircleDot,
  Plus,
  Settings2,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { formatCurrencyINR, formatDate, formatDateTime } from '../utils/formatters';

function toDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function isSameDay(left, right) {
  return (
    left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate()
  );
}

function isSameMonth(left, right) {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
}

function getFirstName(name) {
  const value = String(name || '').trim();
  if (!value) return 'there';
  return value.split(/\s+/)[0];
}

function getGreeting(now) {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function daysAgoLabel(value) {
  const date = toDate(value);
  if (!date) return 'No recent updates';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days <= 0) return 'Updated today';
  if (days === 1) return 'Updated 1 day ago';
  return `Updated ${days} days ago`;
}

function countEntityVisits(activities, entityTypes) {
  const today = new Date();
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - 7);

  return activities.filter((item) => {
    const timestamp = toDate(item.timestamp);
    if (!timestamp || timestamp < weekStart) {
      return false;
    }
    const entityType = String(item.entityType || item.entity_type || '').toLowerCase();
    return entityTypes.includes(entityType);
  }).length;
}

function formatVisitText(count) {
  if (!count) return 'Visited 0 times this week.';
  if (count === 1) return 'Visited 1 time this week.';
  return `Visited ${count} times this week.`;
}

function toRelativeTime(value) {
  const timestamp = toDate(value);
  if (!timestamp) {
    return 'Just now';
  }
  const diffMs = Date.now() - timestamp.getTime();
  const minutes = Math.floor(diffMs / (1000 * 60));
  if (minutes <= 0) {
    return 'Just now';
  }
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d ago`;
  }
  return formatDate(timestamp);
}

function toMeetingKeyword(task) {
  return `${task.taskType || ''} ${task.taskTitle || ''}`.toLowerCase();
}

export default function DashboardPage() {
  usePageTitle('Dashboard');

  const { user } = useAuth();
  const {
    prospects,
    organizations,
    opportunities,
    tasks,
    activities,
    loading,
    error,
  } = useData();

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isAdmin = user?.role === 'Admin';
  const [scope, setScope] = useState(isAdmin ? 'team' : 'mine');
  const [taskTab, setTaskTab] = useState('open');

  const scoped = useMemo(() => {
    if (!isAdmin || scope === 'team') {
      return { prospects, organizations, opportunities, tasks, activities };
    }

    return {
      prospects: prospects.filter((item) => item.ownerId === user?.id),
      organizations: organizations.filter((item) => item.assignedOwner === user?.id),
      opportunities: opportunities.filter((item) => item.assignedOwner === user?.id),
      tasks: tasks.filter((item) => item.assignedTo === user?.id),
      activities: activities.filter((item) => item.userId === user?.id),
    };
  }, [
    activities,
    isAdmin,
    opportunities,
    organizations,
    prospects,
    scope,
    tasks,
    user?.id,
  ]);

  const todaysTasks = useMemo(() => {
    return scoped.tasks.filter((task) => {
      const dueDate = toDate(task.dueDate);
      return Boolean(dueDate && isSameDay(dueDate, today));
    });
  }, [scoped.tasks, today]);

  const openTasks = useMemo(
    () => todaysTasks.filter((task) => task.status !== 'Completed'),
    [todaysTasks],
  );

  const completedTasks = useMemo(
    () => todaysTasks.filter((task) => task.status === 'Completed'),
    [todaysTasks],
  );

  const visibleTasks = taskTab === 'open' ? openTasks : completedTasks;

  const upcomingMeetings = useMemo(() => {
    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + 7);
    return scoped.tasks
      .filter((task) => {
        const keyword = toMeetingKeyword(task);
        return keyword.includes('meeting') || keyword.includes('call') || keyword.includes('demo');
      })
      .filter((task) => task.status !== 'Completed')
      .filter((task) => {
        const dueDate = toDate(task.dueDate);
        return Boolean(dueDate && dueDate >= today && dueDate <= maxDate);
      })
      .sort((first, second) => {
        const firstTime = toDate(first.dueDate)?.getTime() || Number.MAX_SAFE_INTEGER;
        const secondTime = toDate(second.dueDate)?.getTime() || Number.MAX_SAFE_INTEGER;
        return firstTime - secondTime;
      });
  }, [scoped.tasks, today]);

  const kpis = useMemo(() => {
    const wonThisMonth = scoped.opportunities.filter((opportunity) => {
      if (opportunity.stage !== 'Closed Won') {
        return false;
      }
      const closeDate = toDate(opportunity.stageEnteredAt || opportunity.expectedCloseDate || opportunity.createdAt);
      return Boolean(closeDate && isSameMonth(closeDate, now));
    });

    const leadsThisMonth = scoped.prospects.filter((prospect) => {
      const createdDate = toDate(prospect.createdAt || prospect.updatedAt || prospect.followUpDueDate);
      return Boolean(createdDate && isSameMonth(createdDate, now));
    });

    return {
      revenueThisMonth: wonThisMonth.reduce((total, deal) => total + Number(deal.value || 0), 0),
      dealsWonThisMonth: wonThisMonth.length,
      leadsAddedThisMonth: leadsThisMonth.length,
      tasksDueToday: openTasks.length,
    };
  }, [now, openTasks.length, scoped.opportunities, scoped.prospects]);

  const latestDeal = useMemo(() => {
    if (!scoped.opportunities.length) {
      return null;
    }
    return [...scoped.opportunities].sort((first, second) => {
      const firstTime = toDate(first.stageEnteredAt || first.createdAt)?.getTime() || 0;
      const secondTime = toDate(second.stageEnteredAt || second.createdAt)?.getTime() || 0;
      return secondTime - firstTime;
    })[0];
  }, [scoped.opportunities]);

  const latestContact = useMemo(() => {
    if (!scoped.prospects.length) {
      return null;
    }
    return [...scoped.prospects].sort((first, second) => {
      const firstTime = toDate(first.updatedAt || first.createdAt)?.getTime() || 0;
      const secondTime = toDate(second.updatedAt || second.createdAt)?.getTime() || 0;
      return secondTime - firstTime;
    })[0];
  }, [scoped.prospects]);

  const contactVisits = useMemo(
    () => countEntityVisits(scoped.activities, ['customer', 'lead']),
    [scoped.activities],
  );

  const companyVisits = useMemo(
    () => countEntityVisits(scoped.activities, ['company']),
    [scoped.activities],
  );

  const activityFeed = useMemo(() => {
    const directFeed = scoped.activities
      .map((item) => ({
        id: `activity-${item.id || item.timestamp || Math.random()}`,
        title: item.message || `${item.type || 'Activity'} updated`,
        meta: item.type || item.entityType || 'Activity',
        timestamp: item.timestamp || item.createdAt || null,
      }))
      .filter((item) => Boolean(item.timestamp))
      .sort((first, second) => {
        const firstTime = toDate(first.timestamp)?.getTime() || 0;
        const secondTime = toDate(second.timestamp)?.getTime() || 0;
        return secondTime - firstTime;
      })
      .slice(0, 7);

    if (directFeed.length) {
      return directFeed;
    }

    return [
      ...scoped.opportunities.map((opportunity) => ({
        id: `deal-${opportunity.id}`,
        title: `${opportunity.opportunityName} moved to ${opportunity.stage}`,
        meta: 'Deal',
        timestamp: opportunity.stageEnteredAt || opportunity.createdAt,
      })),
      ...scoped.prospects.map((prospect) => ({
        id: `prospect-${prospect.id}`,
        title: `${prospect.firstName || 'Lead'} ${prospect.lastName || ''}`.trim() || 'Lead updated',
        meta: `Lead ${prospect.journeyStage || 'updated'}`,
        timestamp: prospect.updatedAt || prospect.createdAt || prospect.followUpDueDate,
      })),
      ...scoped.tasks.map((task) => ({
        id: `task-${task.id}`,
        title: task.taskTitle,
        meta: `Task ${task.status || 'updated'}`,
        timestamp: task.updatedAt || task.dueDate,
      })),
    ]
      .filter((item) => Boolean(item.timestamp))
      .sort((first, second) => {
        const firstTime = toDate(first.timestamp)?.getTime() || 0;
        const secondTime = toDate(second.timestamp)?.getTime() || 0;
        return secondTime - firstTime;
      })
      .slice(0, 7);
  }, [scoped.activities, scoped.opportunities, scoped.prospects, scoped.tasks]);

  const firstName = getFirstName(user?.name);
  const greeting = getGreeting(now);
  const longDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="crm-home-hub">
      {error && (
        <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <section className="crm-home-hub-header">
        <div>
          <p className="crm-home-hub-date">{longDate}</p>
          <h1 className="crm-home-hub-greeting">{greeting}, {firstName}</h1>
          <p className="crm-home-hub-headline">Sales command center</p>
        </div>

        <div className="crm-home-hub-header-controls">
          {isAdmin && (
            <div className="crm-home-hub-scope-toggle">
              <button
                type="button"
                className={`crm-chip-btn ${scope === 'mine' ? 'active' : ''}`}
                onClick={() => setScope('mine')}
              >
                My Details
              </button>
              <button
                type="button"
                className={`crm-chip-btn ${scope === 'team' ? 'active' : ''}`}
                onClick={() => setScope('team')}
              >
                Team Details
              </button>
            </div>
          )}

          <Link to="/opportunities" className="btn-primary crm-home-hub-primary-action">
            <Plus size={13} /> Create Deal
          </Link>
          <button type="button" className="crm-home-hub-customize">
            <Settings2 size={13} /> Customize
          </button>
        </div>
      </section>

      <section className="crm-home-hub-kpi-grid" aria-label="Dashboard metrics">
        <article className="crm-home-hub-kpi-card">
          <p className="crm-home-hub-kpi-label"><CircleDot size={13} /> Revenue This Month</p>
          <p className="crm-home-hub-kpi-value">{formatCurrencyINR(kpis.revenueThisMonth)}</p>
          <p className="crm-home-hub-kpi-sub">From won deals in the current month</p>
        </article>
        <article className="crm-home-hub-kpi-card">
          <p className="crm-home-hub-kpi-label"><Activity size={13} /> Deals Won</p>
          <p className="crm-home-hub-kpi-value">{kpis.dealsWonThisMonth}</p>
          <p className="crm-home-hub-kpi-sub">Closed-won opportunities this month</p>
        </article>
        <article className="crm-home-hub-kpi-card">
          <p className="crm-home-hub-kpi-label"><Users size={13} /> Leads Added</p>
          <p className="crm-home-hub-kpi-value">{kpis.leadsAddedThisMonth}</p>
          <p className="crm-home-hub-kpi-sub">New leads entering your funnel</p>
        </article>
        <article className="crm-home-hub-kpi-card">
          <p className="crm-home-hub-kpi-label"><CalendarPlus size={13} /> Tasks Due Today</p>
          <p className="crm-home-hub-kpi-value">{kpis.tasksDueToday}</p>
          <p className="crm-home-hub-kpi-sub">Open tasks requiring action today</p>
        </article>
      </section>

      <section className="crm-home-hub-compact-grid">
        <article className="crm-home-hub-card crm-home-hub-card-compact">
          <div className="crm-home-hub-section-head">
            <div className="crm-home-hub-section-title">
              <CalendarDays size={14} /> Meetings
            </div>
            <Link to="/tasks" className="crm-home-hub-inline-action">Open calendar queue</Link>
          </div>

          <div className="crm-home-hub-card-main">
            {upcomingMeetings.length ? (
              <ul className="crm-home-hub-compact-list">
                {upcomingMeetings.slice(0, 3).map((meeting) => (
                  <li key={meeting.id}>
                    <span>{meeting.taskTitle}</span>
                    <small>{formatDate(meeting.dueDate)}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="crm-home-hub-card-text">No upcoming meetings in the next 7 days.</p>
            )}
          </div>

          <div className="crm-home-hub-calendar-strip" aria-hidden="true">
            <span className="crm-home-hub-calendar-icon gmail">G</span>
            <span className="crm-home-hub-calendar-icon outlook">O</span>
            <span className="crm-home-hub-calendar-icon exchange">E</span>
          </div>
        </article>

        <article className="crm-home-hub-card crm-home-hub-card-compact">
          <div className="crm-home-hub-row-head">
            <div className="crm-home-hub-section-title">
              <CalendarPlus size={14} /> Tasks
            </div>

            <div className="crm-home-hub-task-controls">
              <Link to="/tasks" className="crm-home-hub-task-add" title="Open tasks">
                <Plus size={14} />
              </Link>
              <div className="crm-home-hub-task-tabs">
                <button
                  type="button"
                  className={taskTab === 'open' ? 'active' : ''}
                  onClick={() => setTaskTab('open')}
                >
                  Open
                </button>
                <button
                  type="button"
                  className={taskTab === 'completed' ? 'active' : ''}
                  onClick={() => setTaskTab('completed')}
                >
                  Completed
                </button>
              </div>
            </div>
          </div>

          {visibleTasks.length ? (
            <ul className="crm-home-hub-task-list compact">
              {visibleTasks.slice(0, 4).map((task) => (
                <li key={task.id}>
                  <span>{task.taskTitle}</span>
                  <small>{task.priority} - {formatDate(task.dueDate)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="crm-home-hub-card-text">You have no {taskTab} tasks today.</p>
          )}

          <div className="crm-home-hub-card-actions">
            <Link to="/tasks" className="btn-secondary crm-home-hub-new-task-btn">
              <Plus size={13} /> New Task
            </Link>
          </div>
        </article>
      </section>

      <section className="crm-home-hub-section">
        <div className="crm-home-hub-section-head">
          <div className="crm-home-hub-section-title">
            <CircleDot size={14} /> Frequently visited
          </div>
        </div>

        <div className="crm-home-hub-grid-two">
          <Link to="/prospects" className="crm-home-hub-mini-card">
            <p className="crm-home-hub-mini-title">Contacts</p>
            <p className="crm-home-hub-mini-sub">{formatVisitText(contactVisits)}</p>
          </Link>
          <Link to="/organizations" className="crm-home-hub-mini-card">
            <p className="crm-home-hub-mini-title">Companies</p>
            <p className="crm-home-hub-mini-sub">{formatVisitText(companyVisits)}</p>
          </Link>
        </div>
      </section>

      <section className="crm-home-hub-section">
        <div className="crm-home-hub-section-head">
          <div className="crm-home-hub-section-title">
            <CircleDot size={14} /> Recent activity
          </div>
          <Link to="/activities" className="crm-home-hub-inline-action">View full feed</Link>
        </div>

        <div className="crm-home-hub-activity-layout">
          <div className="crm-home-hub-grid-two">
            <article className="crm-home-hub-activity-card">
              <p className="crm-home-hub-activity-kicker">Deal</p>
              {latestDeal ? (
                <>
                  <p className="crm-home-hub-activity-title">{latestDeal.opportunityName}</p>
                  <p className="crm-home-hub-activity-sub">
                    {latestDeal.stage} - {formatCurrencyINR(latestDeal.value || 0)}
                  </p>
                  <p className="crm-home-hub-activity-meta">
                    {daysAgoLabel(latestDeal.stageEnteredAt || latestDeal.createdAt)}
                  </p>
                </>
              ) : (
                <p className="crm-home-hub-activity-sub">No deal activity yet.</p>
              )}
            </article>

            <article className="crm-home-hub-activity-card">
              <p className="crm-home-hub-activity-kicker">
                Contact <span className="crm-home-hub-lead-badge">LEAD</span>
              </p>
              {latestContact ? (
                <>
                  <p className="crm-home-hub-activity-title">{latestContact.email || latestContact.firstName}</p>
                  <p className="crm-home-hub-activity-meta">
                    {daysAgoLabel(latestContact.updatedAt || latestContact.createdAt)}
                  </p>
                  <Link to="/prospects" className="crm-home-hub-summary-link">
                    Summarize contact
                  </Link>
                </>
              ) : (
                <p className="crm-home-hub-activity-sub">No contact activity yet.</p>
              )}
            </article>
          </div>

          <article className="crm-home-hub-feed-card">
            <p className="crm-home-hub-activity-kicker">Live activity feed</p>
            <ul className="crm-home-hub-feed-list">
              {activityFeed.map((item) => (
                <li key={item.id}>
                  <span className="crm-home-hub-feed-dot" aria-hidden="true" />
                  <div>
                    <p className="crm-home-hub-feed-title">{item.title}</p>
                    <small>{item.meta} - {toRelativeTime(item.timestamp)}</small>
                    <small>{formatDateTime(item.timestamp)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>

      {loading ? (
        <p className="crm-home-hub-loading">Refreshing dashboard...</p>
      ) : null}
    </div>
  );
}
