import {
  Activity,
  Building2,
  CheckSquare,
  DollarSign,
  Handshake,
  LayoutDashboard,
  Mail,
  Settings,
  ShieldAlert,
  User,
  Users,
  Zap,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

const coreItems = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/prospects', label: 'Customers', icon: User },
  { to: '/organizations', label: 'Companies', icon: Building2 },
  { to: '/opportunities', label: 'Deals', icon: Handshake },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/revenue', label: 'Revenue', icon: DollarSign },
  { to: '/automation', label: 'Automation', icon: Zap },
  { to: '/email-campaigns', label: 'Email Campaigns', icon: Mail },
];

const workspaceItems = [
  { to: '/activities', label: 'Activities', icon: Activity },
  { to: '/support-cases', label: 'Support', icon: ShieldAlert },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function NavItem({ item, onClose }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      onClick={onClose}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'nav-item-active' : 'nav-item-idle'}`
      }
    >
      <Icon size={16} className="shrink-0 opacity-90" />
      <span>{item.label}</span>
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }) {
  return (
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[17rem] flex-col border-r p-5 transition-transform duration-300 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ background: 'var(--card)', borderColor: 'var(--card-border)' }}
      >
        <div className="mb-6 flex items-center gap-3 px-1">
          <span className="klyro-mark sidebar-logo-mark" aria-hidden="true">
            <span className="klyro-mark-letter">K</span>
            <span className="klyro-mark-node" />
          </span>
          <div>
            <p className="text-sm font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>KlyroCRM</p>
            <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>Clarity in Every Deal.</p>
          </div>
        </div>

        <nav className="space-y-1">
          {coreItems.map((item) => (
            <NavItem key={item.to} item={item} onClose={onClose} />
          ))}
        </nav>

        <div className="my-4" style={{ height: '1px', background: 'var(--card-border)' }} />

        <nav className="space-y-1">
          <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--ink-muted)' }}>
            Workspace
          </p>
          {workspaceItems.map((item) => (
            <NavItem key={item.to} item={item} onClose={onClose} />
          ))}
        </nav>

        <div className="mt-auto pt-4">
          <div
            className="plan-badge rounded-xl px-3 py-2.5 text-xs"
            style={{
              background: 'rgba(245,158,11,0.08)',
              border: '1px solid rgba(245,158,11,0.2)',
              color: '#92400e',
            }}
          >
            <span className="font-semibold">Free Plan</span> - Upgrade to unlock repeat follow-ups and automation.
          </div>
        </div>
      </aside>

      {open && (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-slate-900/40 lg:hidden"
          onClick={onClose}
          aria-label="Close sidebar"
        />
      )}
    </>
  );
}
