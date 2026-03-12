import { BriefcaseBusiness, CheckCircle2, CircleAlert, Mail, Phone } from 'lucide-react';
import { useMemo } from 'react';
import DetailOverlay from './DetailOverlay';
import { AvatarBadge, AvatarUploader } from './AvatarBadge';
import { formatDate } from '../utils/formatters';

function pseudoPhone(seed = '0000') {
  const numeric = String(seed).replace(/\D/g, '');
  const suffix = (numeric + '0000000000').slice(-10);
  return `+1 ${suffix.slice(0, 3)}-${suffix.slice(3, 6)}-${suffix.slice(6)}`;
}

function pseudoJoinDate(seed = '0') {
  const number = String(seed)
    .split('')
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const date = new Date();
  date.setMonth(date.getMonth() - (number % 36));
  date.setDate(Math.max(1, (number % 28) + 1));
  return date.toISOString();
}

function buildMonthlyConversion(deals) {
  const buckets = [];
  const now = new Date();

  for (let index = 5; index >= 0; index -= 1) {
    const pointDate = new Date(now.getFullYear(), now.getMonth() - index, 1);
    buckets.push({
      key: `${pointDate.getFullYear()}-${pointDate.getMonth() + 1}`,
      label: pointDate.toLocaleDateString('en-US', { month: 'short' }),
      won: 0,
      total: 0,
    });
  }

  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  deals.forEach((deal) => {
    const dateValue = deal.stageEnteredAt || deal.createdAt;
    if (!dateValue) {
      return;
    }
    const stamp = new Date(dateValue);
    if (Number.isNaN(stamp.getTime())) {
      return;
    }
    const key = `${stamp.getFullYear()}-${stamp.getMonth() + 1}`;
    const bucket = byKey.get(key);
    if (!bucket) {
      return;
    }
    bucket.total += 1;
    if (deal.stage === 'Closed Won') {
      bucket.won += 1;
    }
  });

  return buckets.map((bucket) => ({
    ...bucket,
    rate: bucket.total ? Math.round((bucket.won / bucket.total) * 100) : 0,
  }));
}

export default function EmployeeProfileOverlay({
  member,
  tasks = [],
  opportunities = [],
  onClose,
}) {
  const insights = useMemo(() => {
    if (!member) {
      return null;
    }

    const memberDeals = opportunities.filter((deal) => deal.assignedOwner === member.id);
    const wonDeals = memberDeals.filter((deal) => deal.stage === 'Closed Won');
    const lostDeals = memberDeals.filter((deal) => deal.stage === 'Closed Lost');
    const totalDeals = memberDeals.length;
    const winRate = totalDeals ? Math.round((wonDeals.length / totalDeals) * 100) : 0;

    const memberTasks = tasks.filter((task) => task.assignedTo === member.id);
    const completedTasks = memberTasks.filter((task) => task.status === 'Completed').length;
    const pendingTasks = memberTasks.length - completedTasks;
    const completionRate = memberTasks.length
      ? Math.round((completedTasks / memberTasks.length) * 100)
      : 0;

    const totalActivePipeline = opportunities
      .filter((deal) => deal.stage !== 'Closed Won' && deal.stage !== 'Closed Lost')
      .reduce((sum, deal) => sum + Number(deal.value || 0), 0);
    const memberPipeline = memberDeals
      .filter((deal) => deal.stage !== 'Closed Won' && deal.stage !== 'Closed Lost')
      .reduce((sum, deal) => sum + Number(deal.value || 0), 0);
    const pipelineContribution = totalActivePipeline
      ? Math.round((memberPipeline / totalActivePipeline) * 100)
      : 0;

    const stageBreakdown = ['Discovery', 'Discussion', 'Proposal', 'Negotiation'].map((stage) => ({
      stage,
      count: memberDeals.filter((deal) => deal.stage === stage).length,
    }));

    return {
      wonDeals: wonDeals.length,
      lostDeals: lostDeals.length,
      totalDeals,
      winRate,
      completedTasks,
      pendingTasks,
      completionRate,
      pipelineContribution,
      conversionByMonth: buildMonthlyConversion(memberDeals),
      stageBreakdown,
    };
  }, [member, opportunities, tasks]);

  if (!member || !insights) {
    return null;
  }

  const phone = member.phone || pseudoPhone(member.id);
  const joinDate = member.inviteAcceptedAt || member.invitedAt || pseudoJoinDate(member.id);

  return (
    <DetailOverlay
      isOpen={Boolean(member)}
      onClose={onClose}
      title={member.name}
      subtitle={`${member.role} · Team member profile`}
    >
      <section className="crm-profile-header-grid">
        <AvatarUploader
          mediaKey={`user:${member.id}`}
          name={member.name}
          label="Upload photo"
          size={92}
        />
        <div className="crm-profile-info-card">
          <div className="crm-list-item">
            <p className="crm-list-item-title">{member.name}</p>
            <p className="crm-list-item-sub">{member.role}</p>
          </div>
          <div className="crm-list-item">
            <p className="crm-list-item-sub">
              <Mail size={13} /> {member.email || 'No email'}
            </p>
            <p className="crm-list-item-sub">
              <Phone size={13} /> {phone}
            </p>
            <p className="crm-list-item-sub">Joined {formatDate(joinDate)}</p>
          </div>
        </div>
      </section>

      <section className="crm-metric-grid">
        <article className="crm-metric-card">
          <span>Deals Won</span>
          <strong>{insights.wonDeals}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Deals Lost</span>
          <strong>{insights.lostDeals}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Total Deals</span>
          <strong>{insights.totalDeals}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Win Rate</span>
          <strong>{insights.winRate}%</strong>
        </article>
        <article className="crm-metric-card">
          <span>Tasks Completed</span>
          <strong>{insights.completedTasks}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Tasks Pending</span>
          <strong>{insights.pendingTasks}</strong>
        </article>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>Conversion Rate Chart</h3>
          <div className="crm-chart-surface">
            {insights.conversionByMonth.map((point) => (
              <div key={point.key} className="crm-bar-col">
                <span className="crm-bar-fill" style={{ height: `${Math.max(point.rate, 8)}%` }} />
                <span className="crm-bar-label">{point.label}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="crm-overlay-card">
          <h3>Task Completion Progress</h3>
          <div className="crm-progress-block">
            <div className="crm-progress-meta">
              <span>{insights.completedTasks} completed</span>
              <strong>{insights.completionRate}%</strong>
            </div>
            <div className="crm-health-track">
              <span
                className="crm-health-fill"
                style={{ width: `${Math.max(insights.completionRate, 6)}%` }}
              />
            </div>
          </div>

          <h3 className="mt-4">Deal Pipeline Contribution</h3>
          <div className="crm-progress-block">
            <div className="crm-progress-meta">
              <span>Active pipeline owned</span>
              <strong>{insights.pipelineContribution}%</strong>
            </div>
            <div className="crm-health-track">
              <span
                className="crm-health-fill accent"
                style={{ width: `${Math.max(insights.pipelineContribution, 4)}%` }}
              />
            </div>
          </div>
        </article>
      </section>

      <section className="crm-overlay-card">
        <h3>Pipeline Stage Contribution</h3>
        <div className="crm-chip-row">
          {insights.stageBreakdown.map((item) => (
            <div key={item.stage} className="crm-stat-chip">
              <span>{item.stage}</span>
              <strong>{item.count}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="crm-overlay-card">
        <h3>Performance Summary</h3>
        <ul className="crm-activity-list">
          <li className="crm-activity-item">
            <p className="crm-activity-title">
              <CheckCircle2 size={14} /> Win rate trend
            </p>
            <p className="crm-activity-sub">
              Current win rate is {insights.winRate}% across {insights.totalDeals} tracked deals.
            </p>
          </li>
          <li className="crm-activity-item">
            <p className="crm-activity-title">
              <BriefcaseBusiness size={14} /> Pipeline ownership
            </p>
            <p className="crm-activity-sub">
              This teammate contributes {insights.pipelineContribution}% of active pipeline.
            </p>
          </li>
          <li className="crm-activity-item">
            <p className="crm-activity-title">
              <CircleAlert size={14} /> Task execution
            </p>
            <p className="crm-activity-sub">
              {insights.completedTasks} tasks completed with {insights.pendingTasks} pending.
            </p>
          </li>
        </ul>
      </section>
    </DetailOverlay>
  );
}
