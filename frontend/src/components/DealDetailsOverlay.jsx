import { CalendarDays, ChartNoAxesCombined, CircleGauge, Mail, PhoneCall } from 'lucide-react';
import { useMemo } from 'react';
import DetailOverlay from './DetailOverlay';
import { AvatarBadge } from './AvatarBadge';
import { formatCurrencyINR, formatDate, formatDateTime } from '../utils/formatters';

const STAGE_FLOW = ['Discovery', 'Discussion', 'Proposal', 'Negotiation', 'Closed Won'];

function getStageProgress(stage) {
  const index = STAGE_FLOW.indexOf(stage);
  if (index < 0) {
    return 8;
  }
  return Math.round(((index + 1) / STAGE_FLOW.length) * 100);
}

function getCompanyTimeline(companyDeals, currentDealId) {
  return companyDeals
    .filter((deal) => deal.id !== currentDealId)
    .sort((first, second) => new Date(second.createdAt || 0) - new Date(first.createdAt || 0));
}

export default function DealDetailsOverlay({
  deal,
  opportunities = [],
  organizations = [],
  users = [],
  tasks = [],
  activities = [],
  prospects = [],
  onClose,
  onEdit,
}) {
  const details = useMemo(() => {
    if (!deal) {
      return null;
    }

    const company = organizations.find((organization) => organization.id === deal.organization) || null;
    const salesperson = users.find((user) => user.id === deal.assignedOwner) || null;
    const relatedProspect = prospects.find((prospect) => prospect.id === deal.customerId) || null;

    const companyDeals = opportunities.filter(
      (opportunity) => opportunity.organization && opportunity.organization === deal.organization,
    );
    const wonDealsWithCompany = companyDeals.filter((item) => item.stage === 'Closed Won').length;
    const totalDealsWithCompany = companyDeals.length;
    const probability = totalDealsWithCompany
      ? Math.round((wonDealsWithCompany / totalDealsWithCompany) * 100)
      : 0;

    const companyTimeline = getCompanyTimeline(companyDeals, deal.id);
    const relatedProspectIds = new Set([
      deal.customerId,
      ...(relatedProspect?.organizationIds || []).includes(deal.organization)
        ? [relatedProspect.id]
        : [],
    ]);

    const linkedTasks = tasks.filter((task) => relatedProspectIds.has(task.relatedProspect));
    const activityLog = activities
      .filter((activity) => relatedProspectIds.has(activity.prospectId))
      .sort((first, second) => new Date(second.timestamp || 0) - new Date(first.timestamp || 0));

    const stageCounts = {
      won: companyDeals.filter((item) => item.stage === 'Closed Won').length,
      lost: companyDeals.filter((item) => item.stage === 'Closed Lost').length,
      open: companyDeals.filter((item) => item.stage !== 'Closed Won' && item.stage !== 'Closed Lost').length,
    };

    return {
      company,
      salesperson,
      relatedProspect,
      companyDeals,
      probability,
      stageCounts,
      companyTimeline,
      linkedTasks,
      activityLog,
      stageProgress: getStageProgress(deal.stage),
    };
  }, [deal, opportunities, organizations, users, tasks, activities, prospects]);

  if (!deal || !details) {
    return null;
  }

  return (
    <DetailOverlay
      isOpen={Boolean(deal)}
      onClose={onClose}
      title={deal.opportunityName}
      subtitle={`${deal.stage} · ${formatCurrencyINR(deal.value)}`}
      actions={
        <button type="button" className="btn-secondary" onClick={() => onEdit?.(deal)}>
          Edit Deal
        </button>
      }
      width={1120}
    >
      <section className="crm-metric-grid">
        <article className="crm-metric-card">
          <span>Deal Value</span>
          <strong>{formatCurrencyINR(deal.value)}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Current Stage</span>
          <strong>{deal.stage}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Conversion Probability</span>
          <strong>{details.probability}%</strong>
        </article>
        <article className="crm-metric-card">
          <span>Created Date</span>
          <strong>{formatDate(deal.createdAt)}</strong>
        </article>
      </section>

      <section className="crm-overlay-card">
        <h3>Deal Overview</h3>
        <div className="crm-overview-grid">
          <div className="crm-list-item">
            <p className="crm-list-item-sub">Company</p>
            <p className="crm-list-item-title">
              {details.company?.organizationName || 'No company linked'}
            </p>
          </div>
          <div className="crm-list-item">
            <p className="crm-list-item-sub">Assigned Sales Person</p>
            <div className="crm-inline-user">
              <AvatarBadge name={details.salesperson?.name || 'Unassigned'} size={34} />
              <div>
                <p className="crm-list-item-title">
                  {details.salesperson?.name || 'Unassigned'}
                </p>
                <p className="crm-list-item-sub">{details.salesperson?.email || 'No email'}</p>
              </div>
            </div>
          </div>
          <div className="crm-list-item">
            <p className="crm-list-item-sub">Related Contact</p>
            <p className="crm-list-item-title">
              {details.relatedProspect
                ? `${details.relatedProspect.firstName} ${details.relatedProspect.lastName}`.trim()
                : 'No contact linked'}
            </p>
          </div>
          <div className="crm-list-item">
            <p className="crm-list-item-sub">Expected Close</p>
            <p className="crm-list-item-title">{formatDate(deal.expectedCloseDate)}</p>
          </div>
        </div>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>
            <CircleGauge size={15} /> Progress Pipeline Bar
          </h3>
          <div className="crm-health-track">
            <span
              className="crm-health-fill accent"
              style={{ width: `${Math.max(details.stageProgress, 6)}%` }}
            />
          </div>
          <div className="crm-chip-row">
            {STAGE_FLOW.map((stage) => (
              <span key={stage} className="crm-stat-chip">
                <span>{stage}</span>
              </span>
            ))}
          </div>

          <h3 className="mt-4">
            <ChartNoAxesCombined size={15} /> Conversion Analytics
          </h3>
          <div className="crm-chart-surface short">
            {[
              { label: 'Won', value: details.stageCounts.won, max: details.companyDeals.length || 1 },
              { label: 'Lost', value: details.stageCounts.lost, max: details.companyDeals.length || 1 },
              { label: 'Open', value: details.stageCounts.open, max: details.companyDeals.length || 1 },
            ].map((item) => (
              <div key={item.label} className="crm-bar-col">
                <span
                  className="crm-bar-fill"
                  style={{
                    height: `${Math.max(Math.round((item.value / item.max) * 100), 10)}%`,
                  }}
                />
                <span className="crm-bar-label">{item.label}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="crm-overlay-card">
          <h3>
            <CalendarDays size={15} /> Previous Deals Timeline
          </h3>
          <div className="crm-activity-list">
            {details.companyTimeline.map((item) => (
              <div key={item.id} className="crm-activity-item">
                <p className="crm-activity-title">{item.opportunityName}</p>
                <p className="crm-activity-sub">
                  {item.stage} · {formatCurrencyINR(item.value)}
                </p>
                <p className="crm-activity-sub">{formatDate(item.createdAt)}</p>
              </div>
            ))}
            {!details.companyTimeline.length ? (
              <p className="crm-activity-sub">No previous deals recorded with this company.</p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>
            <PhoneCall size={15} /> Activity Log
          </h3>
          <div className="crm-activity-list">
            {details.activityLog.map((item) => (
              <div key={item.id} className="crm-activity-item">
                <p className="crm-activity-title">{item.type}</p>
                <p className="crm-activity-sub">{item.message || 'Deal activity'}</p>
                <p className="crm-activity-sub">{formatDateTime(item.timestamp)}</p>
              </div>
            ))}
            {!details.activityLog.length ? (
              <p className="crm-activity-sub">No activity entries linked to this deal yet.</p>
            ) : null}
          </div>
        </article>
        <article className="crm-overlay-card">
          <h3>
            <Mail size={15} /> Emails / Tasks Linked
          </h3>
          <div className="crm-activity-list">
            {details.linkedTasks.map((item) => (
              <div key={item.id} className="crm-activity-item">
                <p className="crm-activity-title">{item.taskTitle}</p>
                <p className="crm-activity-sub">
                  {item.status} · {item.priority} · Due {formatDate(item.dueDate)}
                </p>
              </div>
            ))}
            {!details.linkedTasks.length ? (
              <p className="crm-activity-sub">No linked tasks for this deal.</p>
            ) : null}
          </div>
        </article>
      </section>
    </DetailOverlay>
  );
}
