import { useState } from 'react';
import { AvatarBadge } from '../components/AvatarBadge';
import EmployeeProfileOverlay from '../components/EmployeeProfileOverlay';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { getStoredMedia } from '../utils/avatarStore';

export default function TeamPage() {
  usePageTitle('Team');
  const {
    users,
    addTeamMember,
    updateTeamMemberRole,
    updateTeamMemberCustomerPermission,
    removeTeamMember,
    tasks,
    opportunities,
    loading,
    error,
  } = useData();
  const { user: currentUser } = useAuth();
  const canManageTeam = currentUser?.role === 'Admin';

  const [inviteForm, setInviteForm] = useState({
    name: '',
    email: '',
    role: 'Sales',
    canCreateCustomers: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [removingUserId, setRemovingUserId] = useState('');
  const [actionError, setActionError] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');

  const onInvite = async (event) => {
    if (!canManageTeam) {
      return;
    }
    event.preventDefault();
    setActionError('');
    setSubmitting(true);
    try {
      await addTeamMember(inviteForm);
      setInviteForm({ name: '', email: '', role: 'Sales', canCreateCustomers: true });
    } catch (inviteError) {
      setActionError(inviteError instanceof Error ? inviteError.message : 'Invite failed');
    } finally {
      setSubmitting(false);
    }
  };

  const onRoleChange = async (memberId, role) => {
    if (!canManageTeam) {
      return;
    }
    setActionError('');
    try {
      await updateTeamMemberRole(memberId, role);
    } catch (roleError) {
      setActionError(roleError instanceof Error ? roleError.message : 'Role update failed');
    }
  };

  const onRemoveMember = async (member) => {
    if (!canManageTeam || !member?.id || member.id === currentUser?.id) {
      return;
    }
    const confirmed = window.confirm(`Remove ${member.name} from this workspace?`);
    if (!confirmed) {
      return;
    }

    setActionError('');
    setRemovingUserId(member.id);
    try {
      await removeTeamMember(member.id);
    } catch (removeError) {
      setActionError(removeError instanceof Error ? removeError.message : 'Could not remove member');
    } finally {
      setRemovingUserId('');
    }
  };

  const onCustomerPermissionChange = async (memberId, canCreateCustomers) => {
    if (!canManageTeam) {
      return;
    }
    setActionError('');
    try {
      await updateTeamMemberCustomerPermission(memberId, canCreateCustomers);
    } catch (permissionError) {
      setActionError(
        permissionError instanceof Error
          ? permissionError.message
          : 'Could not update lead-create permission',
      );
    }
  };

  const selectedMember = users.find((member) => member.id === selectedMemberId) || null;

  return (
    <div className="crm-home">
      {(actionError || error) && (
        <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {actionError || error}
        </p>
      )}

      <div className="crm-panel">
        <div className="crm-panel-header">Invite Team Member</div>
        <div className="crm-panel-body">
          <p style={{ fontSize: 12, color: '#556070', marginBottom: 12 }}>Invite flow is API-connected and persisted.</p>
          {!canManageTeam && (
            <p style={{ fontSize: 12, color: '#8b5e34', marginBottom: 10 }}>
              Only admins can invite or manage team members.
            </p>
          )}
          <form className="team-invite-form" onSubmit={onInvite}>
            <input
              className="field"
              placeholder="Full name"
              value={inviteForm.name}
              onChange={(event) => setInviteForm((prev) => ({ ...prev, name: event.target.value }))}
              disabled={!canManageTeam || submitting}
              required
            />
            <input
              className="field"
              type="email"
              placeholder="Email"
              value={inviteForm.email}
              onChange={(event) => setInviteForm((prev) => ({ ...prev, email: event.target.value }))}
              disabled={!canManageTeam || submitting}
              required
            />
            <select
              className="field"
              value={inviteForm.role}
              onChange={(event) =>
                setInviteForm((prev) => ({
                  ...prev,
                  role: event.target.value,
                  canCreateCustomers:
                    event.target.value === 'Admin' ? true : prev.canCreateCustomers,
                }))
              }
              disabled={!canManageTeam || submitting}
            >
              <option>Admin</option>
              <option>Sales</option>
              <option>Support</option>
            </select>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--ink-muted)',
              }}
            >
              <input
                type="checkbox"
                checked={inviteForm.role === 'Admin' ? true : inviteForm.canCreateCustomers}
                onChange={(event) =>
                  setInviteForm((prev) => ({ ...prev, canCreateCustomers: event.target.checked }))
                }
                disabled={!canManageTeam || submitting || inviteForm.role === 'Admin'}
              />
              Can add leads
            </label>
            <button type="submit" className="crm-btn-create" disabled={!canManageTeam || submitting}>
              {submitting ? 'Inviting...' : 'Invite Member'}
            </button>
          </form>
        </div>
      </div>

      <div className="crm-panel">
        <div className="crm-panel-header">
          <span>Team Members</span>
          <span style={{ fontSize: 11, color: '#9aa3af', fontWeight: 500 }}>{users.length} member{users.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="crm-panel-body" style={{ padding: 0 }}>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Lead Create</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <AvatarBadge
                          name={member.name}
                          src={getStoredMedia(`user:${member.id}`)}
                          size={32}
                        />
                        <button
                          type="button"
                          className="crm-table-name-link"
                          style={{ border: 'none', background: 'none', padding: 0 }}
                          onClick={() => setSelectedMemberId(member.id)}
                        >
                          {member.name}
                        </button>
                      </div>
                    </td>
                    <td style={{ color: '#556070', fontSize: 12 }}>{member.email}</td>
                    <td>
                      <select
                        className="field"
                        style={{ width: 140 }}
                        value={member.role}
                        onChange={(event) => onRoleChange(member.id, event.target.value)}
                        disabled={!canManageTeam || loading}
                      >
                        <option>Admin</option>
                        <option>Sales</option>
                        <option>Support</option>
                      </select>
                    </td>
                    <td>
                      {member.invitationPending ? (
                        <span className="crm-badge crm-badge-amber">Pending acceptance</span>
                      ) : (
                        <span className="crm-badge crm-badge-green">Active</span>
                      )}
                    </td>
                    <td>
                      {member.role === 'Admin' ? (
                        <span className="crm-badge crm-badge-amber">Always enabled</span>
                      ) : (
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 12,
                            color: 'var(--ink-muted)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(member.canCreateCustomers)}
                            disabled={!canManageTeam || loading}
                            onChange={(event) =>
                              onCustomerPermissionChange(member.id, event.target.checked)
                            }
                          />
                          Enabled
                        </label>
                      )}
                    </td>
                    <td>
                      {!canManageTeam ? (
                        <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>Admin only</span>
                      ) : member.id === currentUser?.id ? (
                        <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>Current user</span>
                      ) : (
                        <button
                          type="button"
                          className="crm-btn-secondary"
                          onClick={() => onRemoveMember(member)}
                          disabled={Boolean(removingUserId) || loading}
                        >
                          {removingUserId === member.id ? 'Removing...' : 'Remove'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!users.length && (
                  <tr>
                    <td colSpan={6} className="crm-table-empty">
                      <div className="crm-table-empty-title">No team members yet</div>
                      <div className="crm-table-empty-sub">Use the form above to invite your first member.</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selectedMember ? (
        <EmployeeProfileOverlay
          member={selectedMember}
          tasks={tasks}
          opportunities={opportunities}
          onClose={() => setSelectedMemberId('')}
        />
      ) : null}
    </div>
  );
}
