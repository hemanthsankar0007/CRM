import { Mail, MapPin, Phone, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import DetailOverlay from './DetailOverlay';
import { AvatarUploader } from './AvatarBadge';
import { formatCurrencyINR, formatDate, formatDateTime } from '../utils/formatters';

const COMPANY_TABS = ['Deals', 'Contacts', 'Tasks', 'Activity Timeline'];

function deriveCompanyEmail(company) {
  if (company?.email) {
    return company.email;
  }
  const domain = String(company?.website || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .trim();
  if (domain) {
    return `hello@${domain}`;
  }
  const fallback = String(company?.organizationName || 'company')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 14);
  return `hello@${fallback || 'company'}.com`;
}

export default function CompanyDetailsOverlay({
  company,
  users = [],
  prospects = [],
  opportunities = [],
  tasks = [],
  activities = [],
  onClose,
  onEdit,
}) {
  const [activeTab, setActiveTab] = useState('Deals');

  const insights = useMemo(() => {
    if (!company) {
      return null;
    }
    const linkedProspects = prospects.filter(
      (prospect) =>
        (company.linkedProspects || []).includes(prospect.id)
        || (prospect.organizationIds || []).includes(company.id),
    );
    const linkedDeals = opportunities.filter(
      (opportunity) =>
        opportunity.organization === company.id
        || (company.linkedOpportunities || []).includes(opportunity.id),
    );
    const linkedProspectIds = new Set(linkedProspects.map((prospect) => prospect.id));
    const linkedTasks = tasks.filter((task) => linkedProspectIds.has(task.relatedProspect));
    const linkedActivity = activities
      .filter((activity) => linkedProspectIds.has(activity.prospectId))
      .sort((first, second) => new Date(second.timestamp || 0) - new Date(first.timestamp || 0));

    const wonDeals = linkedDeals.filter((deal) => deal.stage === 'Closed Won');
    const lostDeals = linkedDeals.filter((deal) => deal.stage === 'Closed Lost');
    const conversion = linkedDeals.length
      ? Math.round((wonDeals.length / linkedDeals.length) * 100)
      : 0;

    return {
      linkedProspects,
      linkedDeals,
      linkedTasks,
      linkedActivity,
      wonDeals,
      lostDeals,
      conversion,
      owner: users.find((user) => user.id === company.assignedOwner) || null,
    };
  }, [company, prospects, opportunities, tasks, activities, users]);

  if (!company || !insights) {
    return null;
  }

  return (
    <DetailOverlay
      isOpen={Boolean(company)}
      onClose={onClose}
      title={company.organizationName || 'Company Profile'}
      subtitle={`${company.industry || 'Industry not set'} · Company workspace`}
      actions={
        onEdit ? (
          <button type="button" className="btn-secondary" onClick={onEdit}>
            Edit Company
          </button>
        ) : null
      }
      width={1120}
    >
      <section className="crm-company-hero-grid">
        <div className="crm-overlay-card">
          <h3>Company Logo</h3>
          <AvatarUploader
            mediaKey={`company:${company.id}`}
            name={company.organizationName}
            label="Upload logo"
            square
            size={96}
          />
        </div>

        <div className="crm-overlay-card">
          <h3>Company Info Card</h3>
          <div className="crm-overview-grid">
            <div className="crm-list-item">
              <p className="crm-list-item-sub">Company name</p>
              <p className="crm-list-item-title">{company.organizationName}</p>
            </div>
            <div className="crm-list-item">
              <p className="crm-list-item-sub">Industry</p>
              <p className="crm-list-item-title">{company.industry || 'Not set'}</p>
            </div>
            <div className="crm-list-item">
              <p className="crm-list-item-sub">Website</p>
              <p className="crm-list-item-title">{company.website || '-'}</p>
            </div>
            <div className="crm-list-item">
              <p className="crm-list-item-sub">
                <Mail size={13} /> Email
              </p>
              <p className="crm-list-item-title">{deriveCompanyEmail(company)}</p>
            </div>
            <div className="crm-list-item">
              <p className="crm-list-item-sub">
                <Phone size={13} /> Phone
              </p>
              <p className="crm-list-item-title">{company.workPhone || '-'}</p>
            </div>
            <div className="crm-list-item">
              <p className="crm-list-item-sub">
                <MapPin size={13} /> Address
              </p>
              <p className="crm-list-item-title">{company.address || '-'}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="crm-metric-grid">
        <article className="crm-metric-card">
          <span>Total Deals</span>
          <strong>{insights.linkedDeals.length}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Deals Won</span>
          <strong>{insights.wonDeals.length}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Deals Lost</span>
          <strong>{insights.lostDeals.length}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Conversion</span>
          <strong>{insights.conversion}%</strong>
        </article>
      </section>

      <section className="crm-overlay-card">
        <div className="crm-tab-row">
          {COMPANY_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              className={`crm-tab-btn ${activeTab === tab ? 'is-active' : ''}`.trim()}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === 'Deals' ? (
          <div className="crm-activity-list">
            {insights.linkedDeals.map((deal) => (
              <div key={deal.id} className="crm-activity-item">
                <p className="crm-activity-title">{deal.opportunityName}</p>
                <p className="crm-activity-sub">
                  {deal.stage} · {formatCurrencyINR(deal.value)}
                </p>
                <p className="crm-activity-sub">Created {formatDate(deal.createdAt)}</p>
              </div>
            ))}
            {!insights.linkedDeals.length ? (
              <p className="crm-activity-sub">No deals linked to this company yet.</p>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'Contacts' ? (
          <div className="crm-activity-list">
            {insights.linkedProspects.map((prospect) => (
              <div key={prospect.id} className="crm-activity-item">
                <p className="crm-activity-title">
                  {`${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || 'Unnamed'}
                </p>
                <p className="crm-activity-sub">{prospect.email || 'No email'}</p>
                <p className="crm-activity-sub">{prospect.phoneNumber || 'No phone'}</p>
              </div>
            ))}
            {!insights.linkedProspects.length ? (
              <p className="crm-activity-sub">No contacts linked yet.</p>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'Tasks' ? (
          <div className="crm-activity-list">
            {insights.linkedTasks.map((task) => (
              <div key={task.id} className="crm-activity-item">
                <p className="crm-activity-title">{task.taskTitle}</p>
                <p className="crm-activity-sub">
                  {task.status} · {task.priority} · Due {formatDate(task.dueDate)}
                </p>
              </div>
            ))}
            {!insights.linkedTasks.length ? (
              <p className="crm-activity-sub">No tasks linked to this company.</p>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'Activity Timeline' ? (
          <div className="crm-activity-list">
            {insights.linkedActivity.map((activity) => (
              <div key={activity.id} className="crm-activity-item">
                <p className="crm-activity-title">{activity.type}</p>
                <p className="crm-activity-sub">{activity.message || 'Company activity'}</p>
                <p className="crm-activity-sub">{formatDateTime(activity.timestamp)}</p>
              </div>
            ))}
            {!insights.linkedActivity.length ? (
              <p className="crm-activity-sub">No activity timeline entries yet.</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="crm-overlay-card">
        <h3>
          <Users size={15} /> Company Snapshot
        </h3>
        <div className="crm-chip-row">
          <div className="crm-stat-chip">
            <span>Owner</span>
            <strong>{insights.owner?.name || 'Unassigned'}</strong>
          </div>
          <div className="crm-stat-chip">
            <span>Employee Size</span>
            <strong>{company.employeeSize || 'Not set'}</strong>
          </div>
          <div className="crm-stat-chip">
            <span>Pipeline Value</span>
            <strong>
              {formatCurrencyINR(
                insights.linkedDeals
                  .filter((deal) => deal.stage !== 'Closed Won' && deal.stage !== 'Closed Lost')
                  .reduce((sum, deal) => sum + Number(deal.value || 0), 0),
              )}
            </strong>
          </div>
        </div>
      </section>
    </DetailOverlay>
  );
}
