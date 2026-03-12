import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AddEntityModal from '../components/AddEntityModal';
import TopNav from '../components/TopNav';
import WelcomeBackModal from '../components/WelcomeBackModal';
import { useAuth, WELCOME_MODAL_SESSION_KEY } from '../context/AuthContext';
import { useData } from '../context/DataContext';

function getBreadcrumb(pathname) {
  const map = {
    '/dashboard': ['Home'],
    '/prospects': ['Home', 'Leads'],
    '/organizations': ['Home', 'Companies'],
    '/opportunities': ['Home', 'Deals'],
    '/tasks': ['Home', 'Tasks'],
    '/activities': ['Home', 'Activities'],
    '/support-cases': ['Home', 'Support'],
    '/revenue': ['Home', 'Reports'],
    '/automation': ['Home', 'Automation'],
    '/email-campaigns': ['Home', 'Email Campaigns'],
    '/team': ['Home', 'Team'],
    '/settings': ['Home', 'Settings'],
  };
  const base = Object.keys(map).find((k) => pathname.startsWith(k) && k !== '/dashboard')
    || (pathname === '/dashboard' ? '/dashboard' : null);
  return map[base] || ['Home'];
}

export default function MainLayout() {
  const location = useLocation();
  const { user, organization } = useAuth();
  const { acceptTeamInvite, loading } = useData();
  const crumbs = getBreadcrumb(location.pathname);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [modalTab, setModalTab] = useState(null);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      return;
    }
    try {
      const shouldShowWelcome = sessionStorage.getItem(WELCOME_MODAL_SESSION_KEY) === '1';
      if (shouldShowWelcome) {
        setShowWelcomeModal(true);
      }
    } catch {
      // Ignore storage errors; app should remain usable.
    }
  }, [user?.id]);

  const handleCloseWelcomeModal = useCallback(() => {
    setShowWelcomeModal(false);
    try {
      sessionStorage.removeItem(WELCOME_MODAL_SESSION_KEY);
    } catch {
      // Ignore storage errors when clearing one-time modal marker.
    }
  }, []);

  const contextualAdd = useMemo(() => {
    if (location.pathname.startsWith('/prospects')) return { tab: 'person', label: 'Add Lead' };
    if (location.pathname.startsWith('/organizations')) return { tab: 'company', label: 'Add Company' };
    if (location.pathname.startsWith('/opportunities')) return { tab: 'deal', label: 'Add Deal' };
    if (location.pathname.startsWith('/tasks')) return { tab: 'followup', label: 'Add Task' };
    if (location.pathname.startsWith('/support-cases')) return { tab: 'support', label: 'Add Support Case' };
    if (location.pathname.startsWith('/email-campaigns')) return { tab: 'person', label: 'Add Target Lead' };
    if (location.pathname.startsWith('/automation')) return { tab: 'followup', label: 'Add Follow-up' };
    return null;
  }, [location.pathname]);

  const invitationPending = Boolean(user?.invitationPending);

  const handleAcceptInvite = async () => {
    setInviteError('');
    setAcceptingInvite(true);
    try {
      await acceptTeamInvite();
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : 'Could not accept invitation');
    } finally {
      setAcceptingInvite(false);
    }
  };

  return (
    <div className="crm-shell">
      <TopNav />

      {/* Breadcrumb bar */}
      <div className="crm-breadcrumb-bar crm-breadcrumb-layout">
        <div className="flex items-center gap-2 overflow-x-auto">
          {crumbs.map((crumb, i) => (
            <span key={crumb} className="crm-breadcrumb-item">
              {i > 0 && <span className="crm-breadcrumb-sep">&gt;</span>}
              <span className={i === crumbs.length - 1 ? 'crm-breadcrumb-current' : 'crm-breadcrumb-link'}>
                {crumb}
              </span>
            </span>
          ))}
        </div>
        {contextualAdd && !invitationPending && (
          <button
            type="button"
            className="btn-primary crm-breadcrumb-action"
            onClick={() => setModalTab(contextualAdd.tab)}
          >
            {contextualAdd.label}
          </button>
        )}
      </div>

      {/* Main content */}
      <main className="crm-main">
        {invitationPending ? (
          <section className="crm-panel crm-invite-panel">
            <div className="crm-panel-header">
              <span>Team Invitation Pending</span>
            </div>
            <div className="crm-panel-body space-y-3">
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                Your account is invited to this workspace. Accept the invitation to unlock leads, deals, tasks,
                and the rest of your team data.
              </p>
              {inviteError && (
                <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {inviteError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleAcceptInvite}
                  disabled={acceptingInvite || loading}
                >
                  {acceptingInvite ? 'Accepting...' : 'Accept Invitation'}
                </button>
                <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  You can start working immediately after acceptance.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <div className="crm-route-content">
            <Outlet />
          </div>
        )}
      </main>

      {modalTab ? <AddEntityModal defaultTab={modalTab} onClose={() => setModalTab(null)} /> : null}
      <WelcomeBackModal
        open={showWelcomeModal}
        onClose={handleCloseWelcomeModal}
        userName={user?.name}
        workspaceName={organization?.name}
      />
    </div>
  );
}
