import { Building2, FileText, Mail, Phone, StickyNote, User } from 'lucide-react';
import { useMemo } from 'react';
import DetailOverlay from './DetailOverlay';
import { AvatarUploader } from './AvatarBadge';
import { formatCurrencyINR, formatDate, formatDateTime } from '../utils/formatters';

export default function CustomerProfileOverlay({
  prospect,
  organizations = [],
  opportunities = [],
  tasks = [],
  activities = [],
  users = [],
  onClose,
  onEdit,
  onDelete,
}) {
  const details = useMemo(() => {
    if (!prospect) {
      return null;
    }
    const linkedCompanies = organizations.filter((organization) =>
      (prospect.organizationIds || []).includes(organization.id),
    );
    const linkedDeals = opportunities.filter((deal) =>
      (prospect.opportunityIds || []).includes(deal.id),
    );
    const linkedTasks = tasks.filter((task) => task.relatedProspect === prospect.id);
    const communication = activities
      .filter((activity) => activity.prospectId === prospect.id)
      .sort((first, second) => new Date(second.timestamp || 0) - new Date(first.timestamp || 0));
    const owner = users.find((user) => user.id === prospect.ownerId) || null;

    return {
      linkedCompanies,
      linkedDeals,
      linkedTasks,
      communication,
      owner,
    };
  }, [prospect, organizations, opportunities, tasks, activities, users]);

  if (!prospect || !details) {
    return null;
  }

  const fullName = `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || 'Unnamed customer';

  return (
    <DetailOverlay
      isOpen={Boolean(prospect)}
      onClose={onClose}
      title={fullName}
      subtitle="Customer profile"
      actions={
        <>
          <button type="button" className="btn-secondary" onClick={() => onEdit?.(prospect)}>
            Edit
          </button>
          <button type="button" className="btn-secondary" onClick={() => onDelete?.(prospect)}>
            Delete
          </button>
        </>
      }
      width={1080}
    >
      <section className="crm-profile-header-grid">
        <AvatarUploader
          mediaKey={`customer:${prospect.id}`}
          name={fullName}
          label="Upload photo"
          size={90}
        />
        <div className="crm-profile-info-card">
          <div className="crm-list-item">
            <p className="crm-list-item-title">{fullName}</p>
            <p className="crm-list-item-sub">{prospect.jobRole || 'Role not set'}</p>
          </div>
          <div className="crm-list-item">
            <p className="crm-list-item-sub">
              <Mail size={13} /> {prospect.email || 'No email'}
            </p>
            <p className="crm-list-item-sub">
              <Phone size={13} /> {prospect.phoneNumber || 'No phone'}
            </p>
            <p className="crm-list-item-sub">
              <User size={13} /> {details.owner?.name || 'Unassigned owner'}
            </p>
          </div>
        </div>
      </section>

      <section className="crm-metric-grid">
        <article className="crm-metric-card">
          <span>Company</span>
          <strong>{details.linkedCompanies[0]?.organizationName || 'Unassigned'}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Deals</span>
          <strong>{details.linkedDeals.length}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Open Tasks</span>
          <strong>{details.linkedTasks.filter((task) => task.status !== 'Completed').length}</strong>
        </article>
        <article className="crm-metric-card">
          <span>Score</span>
          <strong>{prospect.score || 0}/5</strong>
        </article>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>
            <Building2 size={15} /> Company & Deal Context
          </h3>
          <div className="crm-activity-list">
            {details.linkedCompanies.map((company) => (
              <div key={company.id} className="crm-activity-item">
                <p className="crm-activity-title">{company.organizationName}</p>
                <p className="crm-activity-sub">{company.industry || 'Industry not set'}</p>
              </div>
            ))}
            {!details.linkedCompanies.length ? (
              <p className="crm-activity-sub">No company linked.</p>
            ) : null}
          </div>

          <div className="crm-activity-list mt-3">
            {details.linkedDeals.map((deal) => (
              <div key={deal.id} className="crm-activity-item">
                <p className="crm-activity-title">{deal.opportunityName}</p>
                <p className="crm-activity-sub">
                  {deal.stage} · {formatCurrencyINR(deal.value)}
                </p>
                <p className="crm-activity-sub">Close target {formatDate(deal.expectedCloseDate)}</p>
              </div>
            ))}
            {!details.linkedDeals.length ? (
              <p className="crm-activity-sub">No deals linked to this customer.</p>
            ) : null}
          </div>
        </article>

        <article className="crm-overlay-card">
          <h3>
            <FileText size={15} /> Communication History
          </h3>
          <div className="crm-activity-list">
            {details.communication.map((item) => (
              <div key={item.id} className="crm-activity-item">
                <p className="crm-activity-title">{item.type}</p>
                <p className="crm-activity-sub">{item.message || 'Customer activity'}</p>
                <p className="crm-activity-sub">{formatDateTime(item.timestamp)}</p>
              </div>
            ))}
            {!details.communication.length ? (
              <p className="crm-activity-sub">No communication events tracked yet.</p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="crm-overlay-split-grid">
        <article className="crm-overlay-card">
          <h3>
            <StickyNote size={15} /> Notes
          </h3>
          <div className="crm-activity-list">
            {(prospect.notes || []).map((note) => (
              <div key={note.id} className="crm-activity-item">
                <p className="crm-activity-sub">{note.text}</p>
                <p className="crm-activity-sub">{formatDateTime(note.createdAt)}</p>
              </div>
            ))}
            {!prospect.notes?.length ? (
              <p className="crm-activity-sub">No notes added yet.</p>
            ) : null}
          </div>
        </article>

        <article className="crm-overlay-card">
          <h3>Related Tasks</h3>
          <div className="crm-activity-list">
            {details.linkedTasks.map((task) => (
              <div key={task.id} className="crm-activity-item">
                <p className="crm-activity-title">{task.taskTitle}</p>
                <p className="crm-activity-sub">
                  {task.status} · {task.priority} · Due {formatDate(task.dueDate)}
                </p>
              </div>
            ))}
            {!details.linkedTasks.length ? (
              <p className="crm-activity-sub">No tasks linked to this customer.</p>
            ) : null}
          </div>
        </article>
      </section>
    </DetailOverlay>
  );
}
