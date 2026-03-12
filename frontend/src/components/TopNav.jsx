import {
  Bell,
  Calendar,
  ChevronDown,
  Grid3x3,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import AddEntityModal from './AddEntityModal';

const navItems = [
  { to: '/dashboard', label: 'Home' },
  { to: '/prospects', label: 'Leads' },
  { to: '/organizations', label: 'Companies' },
  { to: '/opportunities', label: 'Deals' },
  { to: '/tasks', label: 'Tasks' },
  { to: '/team', label: 'Team' },
  { to: '/automation', label: 'Automation' },
  { to: '/email-campaigns', label: 'Email Campaigns' },
  { to: '/activities', label: 'Activities' },
  { to: '/revenue', label: 'Reports' },
  { to: '/support-cases', label: 'Support' },
  { to: '/settings', label: 'Settings' },
];

const ADD_OPTIONS = [
  { key: 'person', label: 'New Lead' },
  { key: 'company', label: 'New Company' },
  { key: 'deal', label: 'New Deal' },
  { key: 'followup', label: 'New Follow-up' },
  { key: 'support', label: 'New Support Case' },
];

const VISIBLE_NAV_COUNT = 9;
const visibleItems = navItems.slice(0, VISIBLE_NAV_COUNT);
const moreItems = navItems.slice(VISIBLE_NAV_COUNT);

function formatNotificationTime(value) {
  if (!value) {
    return 'Just now';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Just now';
  }
  const diffMs = Date.now() - date.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < minute) {
    return 'Just now';
  }
  if (diffMs < hour) {
    return `${Math.floor(diffMs / minute)}m ago`;
  }
  if (diffMs < day) {
    return `${Math.floor(diffMs / hour)}h ago`;
  }
  if (diffMs < day * 7) {
    return `${Math.floor(diffMs / day)}d ago`;
  }
  return date.toLocaleDateString();
}

export default function TopNav() {
  const location = useLocation();
  const { user, organization } = useAuth();
  const {
    notifications,
    unreadNotificationCount,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    deleteNotification,
  } = useData();
  const { theme, toggleTheme } = useTheme();

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [clearingNotifications, setClearingNotifications] = useState(false);
  const [readingNotificationId, setReadingNotificationId] = useState('');
  const [deletingNotificationId, setDeletingNotificationId] = useState('');
  const [expandedNotificationId, setExpandedNotificationId] = useState('');
  const [showProfileCard, setShowProfileCard] = useState(false);
  const [modalTab, setModalTab] = useState(null);
  const searchRef = useRef(null);
  const moreRef = useRef(null);
  const notificationsRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    if (showSearch && searchRef.current) {
      searchRef.current.focus();
    }
  }, [showSearch]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setShowMoreMenu(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileCard(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    function onEscape(event) {
      if (event.key !== 'Escape') {
        return;
      }
      setShowMoreMenu(false);
      setShowAddMenu(false);
      setShowNotifications(false);
      setShowProfileCard(false);
      setShowSearch(false);
    }

    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, []);

  useEffect(() => {
    setShowMoreMenu(false);
    setShowAddMenu(false);
    setShowNotifications(false);
    setShowProfileCard(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!showNotifications) {
      return;
    }
    refreshNotifications();
  }, [showNotifications, refreshNotifications]);

  const isMoreActive = moreItems.some((item) => location.pathname.startsWith(item.to));

  const initials = user?.name
    ? user.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
    : 'U';
  const profileName = user?.name || 'Unknown User';
  const profileEmail = user?.email || 'No email available';
  const profileRole = user?.role || 'Sales';
  const profileWorkspace = organization?.name || 'KlyroCRM Workspace';
  const profilePlan = organization?.plan || 'Free';

  const openModal = (tab) => {
    setModalTab(tab);
    setShowAddMenu(false);
  };

  const onToggleNotifications = () => {
    setShowNotifications((previous) => !previous);
  };

  const onNotificationClick = async (notification) => {
    if (!notification?.id) {
      return;
    }
    if (!notification.isRead) {
      setReadingNotificationId(notification.id);
      try {
        await markNotificationRead(notification.id);
      } finally {
        setReadingNotificationId('');
      }
    }
    setExpandedNotificationId((prev) => (prev === notification.id ? '' : notification.id));
  };

  const onMarkAllRead = async () => {
    if (!unreadNotificationCount) {
      return;
    }
    setMarkingAllRead(true);
    try {
      await markAllNotificationsRead();
    } finally {
      setMarkingAllRead(false);
    }
  };

  const onClearNotifications = async () => {
    if (!notifications.length) {
      return;
    }
    setClearingNotifications(true);
    try {
      await clearNotifications();
      setExpandedNotificationId('');
    } finally {
      setClearingNotifications(false);
    }
  };

  const onDeleteNotification = async (event, notificationId) => {
    event.stopPropagation();
    if (!notificationId) {
      return;
    }
    setDeletingNotificationId(notificationId);
    try {
      await deleteNotification(notificationId);
      if (expandedNotificationId === notificationId) {
        setExpandedNotificationId('');
      }
    } finally {
      setDeletingNotificationId('');
    }
  };

  return (
    <>
      <nav className="crm-topnav">
        {/* Left: Logo + nav items */}
        <div className="crm-topnav-left">
          {/* Logo */}
          <NavLink to="/dashboard" className="crm-topnav-logo">
            <span className="crm-topnav-logo-icon klyro-mark" aria-hidden="true">
              <span className="klyro-mark-letter">K</span>
              <span className="klyro-mark-node" />
            </span>
            <span className="crm-topnav-logo-text">KlyroCRM</span>
          </NavLink>

          {/* Nav items */}
          <div className="crm-topnav-items">
            {visibleItems.map((item) => (
              <NavLink
                key={item.to + item.label}
                to={item.to}
                className={({ isActive }) =>
                  `crm-topnav-item ${isActive ? 'crm-topnav-item-active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            ))}

            {/* More dropdown */}
            {moreItems.length > 0 && (
              <div ref={moreRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreMenu((v) => !v)}
                  className={`crm-topnav-item flex items-center gap-1 ${isMoreActive ? 'crm-topnav-item-active' : ''}`}
                >
                  More
                  <ChevronDown size={12} />
                </button>
                {showMoreMenu && (
                  <div className="crm-topnav-more-menu">
                    {moreItems.map((item) => (
                      <NavLink
                        key={item.to + item.label}
                        to={item.to}
                        className={({ isActive }) =>
                          `crm-topnav-more-item ${isActive ? 'crm-topnav-more-item-active' : ''}`
                        }
                        onClick={() => setShowMoreMenu(false)}
                      >
                        {item.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: actions */}
        <div className="crm-topnav-right">
          {/* Upgrade badge */}
          <div className="crm-upgrade-badge">
            <span className="crm-upgrade-free">Free</span>
            <span className="crm-upgrade-text">UPGRADE</span>
          </div>

          {/* Search */}
          {showSearch ? (
            <div className="crm-topnav-search-box">
              <Search size={13} className="shrink-0 opacity-60" />
              <input
                ref={searchRef}
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="crm-topnav-search-input"
              />
              <button type="button" onClick={() => { setShowSearch(false); setSearchQuery(''); }}>
                <X size={13} className="opacity-60 hover:opacity-100" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className="crm-topnav-icon-btn"
              title="Search"
            >
              <Search size={15} />
            </button>
          )}

          {/* Theme */}
          <button
            type="button"
            className="crm-topnav-icon-btn"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {/* Calendar */}
          <button type="button" className="crm-topnav-icon-btn crm-topnav-optional" title="Calendar">
            <Calendar size={15} />
          </button>

          {/* Bell */}
          <div className="relative" ref={notificationsRef}>
            <button
              type="button"
              className="crm-topnav-icon-btn relative"
              title="Notifications"
              onClick={onToggleNotifications}
              aria-haspopup="dialog"
              aria-expanded={showNotifications}
              aria-label="Open notifications"
            >
              <Bell size={15} />
              {unreadNotificationCount > 0 && <span className="crm-notif-dot" />}
              {unreadNotificationCount > 0 && (
                <span className="crm-notif-count">{unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}</span>
              )}
            </button>

            {showNotifications && (
              <section className="crm-notification-popover" role="dialog" aria-label="Notifications">
                <header className="crm-notification-header">
                  <div>
                    <p className="crm-notification-title">Notifications</p>
                    <p className="crm-notification-subtitle">
                      {unreadNotificationCount > 0
                        ? `${unreadNotificationCount} unread update${unreadNotificationCount === 1 ? '' : 's'}`
                        : 'All caught up'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="crm-notification-mark-all"
                    onClick={onMarkAllRead}
                    disabled={!unreadNotificationCount || markingAllRead}
                  >
                    {markingAllRead ? 'Marking...' : 'Mark all read'}
                  </button>
                  <button
                    type="button"
                    className="crm-notification-mark-all"
                    onClick={onClearNotifications}
                    disabled={!notifications.length || clearingNotifications}
                    style={{ marginLeft: 8 }}
                  >
                    {clearingNotifications ? 'Clearing...' : 'Clear all'}
                  </button>
                </header>

                <div className="crm-notification-list">
                  {!notifications.length && (
                    <div className="crm-notification-empty">
                      <p className="crm-notification-empty-title">No notifications yet</p>
                      <p className="crm-notification-empty-subtitle">Workspace updates will show up here.</p>
                    </div>
                  )}

                  {notifications.map((notification) => {
                    const expanded = expandedNotificationId === notification.id;
                    return (
                    <button
                      key={notification.id}
                      type="button"
                      className={`crm-notification-item ${notification.isRead ? '' : 'crm-notification-item-unread'} crm-notification-item-${notification.kind || 'info'}`}
                      onClick={() => onNotificationClick(notification)}
                      disabled={readingNotificationId === notification.id}
                      style={expanded ? { paddingBottom: '0.95rem' } : undefined}
                    >
                      <div className="crm-notification-item-top">
                        <span className="crm-notification-item-title">{notification.title}</span>
                        <span className="crm-notification-item-time">{formatNotificationTime(notification.timestamp)}</span>
                      </div>
                      <p className="crm-notification-item-message">{notification.message}</p>
                      {expanded && (
                        <div
                          style={{
                            marginTop: 8,
                            borderTop: '1px solid var(--card-border)',
                            paddingTop: 8,
                            display: 'grid',
                            gap: 6,
                          }}
                        >
                          <p style={{ fontSize: 11, margin: 0, color: 'var(--ink-muted)' }}>
                            {notification.entityType ? `Entity: ${notification.entityType}` : 'Workspace notification'}
                            {notification.entityId ? ` #${notification.entityId}` : ''}
                          </p>
                          {notification.metadata?.event ? (
                            <p style={{ fontSize: 11, margin: 0, color: 'var(--ink-muted)' }}>
                              Event: {notification.metadata.event}
                            </p>
                          ) : null}
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="crm-table-action-btn"
                              onClick={(event) => onDeleteNotification(event, notification.id)}
                              disabled={deletingNotificationId === notification.id}
                              title="Delete notification"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      )}
                    </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* Settings */}
          <NavLink to="/settings" className="crm-topnav-icon-btn" title="Settings">
            <Settings size={15} />
          </NavLink>

          {/* Avatar */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              className="crm-topnav-avatar"
              title={profileName}
              onClick={() => setShowProfileCard((prev) => !prev)}
              aria-haspopup="dialog"
              aria-expanded={showProfileCard}
              aria-label="Open profile details"
            >
              {initials}
            </button>

            {showProfileCard && (
              <section className="crm-profile-popover" role="dialog" aria-label="Profile details">
                <div className="crm-profile-popover-header">
                  <div className="crm-profile-avatar-lg">{initials}</div>
                  <div>
                    <p className="crm-profile-name">{profileName}</p>
                    <p className="crm-profile-email">{profileEmail}</p>
                  </div>
                </div>

                <div className="crm-profile-meta">
                  <div className="crm-profile-meta-row">
                    <span>Role</span>
                    <strong>{profileRole}</strong>
                  </div>
                  <div className="crm-profile-meta-row">
                    <span>Workspace</span>
                    <strong>{profileWorkspace}</strong>
                  </div>
                  <div className="crm-profile-meta-row">
                    <span>Plan</span>
                    <strong>{profilePlan}</strong>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Grid / apps */}
          <button type="button" className="crm-topnav-icon-btn crm-topnav-optional" title="Apps">
            <Grid3x3 size={15} />
          </button>

          {/* + Create button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              className="crm-topnav-create-btn"
            >
              <Plus size={14} />
              <span>Create</span>
            </button>
            {showAddMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowAddMenu(false)} />
                <ul className="crm-topnav-dropdown">
                  {ADD_OPTIONS.map((opt) => (
                    <li key={opt.key}>
                      <button
                        type="button"
                        className="crm-topnav-dropdown-item"
                        onClick={() => openModal(opt.key)}
                      >
                        {opt.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </nav>

      {modalTab && (
        <AddEntityModal defaultTab={modalTab} onClose={() => setModalTab(null)} />
      )}
    </>
  );
}
