import { Bell, Moon, Plus, Sun } from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getRouteMeta } from '../utils/constants';
import AddEntityModal from './AddEntityModal';

const ADD_OPTIONS = [
  { key: 'person', label: 'New Customer' },
  { key: 'company', label: 'New Company' },
  { key: 'deal', label: 'New Deal' },
  { key: 'followup', label: 'New Follow-up' },
  { key: 'support', label: 'New Support Case' },
];

export default function TopHeader({ onOpenSidebar }) {
  const location = useLocation();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const meta = getRouteMeta(location.pathname);

  const [showAddMenu, setShowAddMenu] = useState(false);
  const [modalTab, setModalTab] = useState(null);

  const openModal = (tab) => {
    setModalTab(tab);
    setShowAddMenu(false);
  };

  const initials = user?.name
    ? user.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
    : 'U';

  return (
    <>
      <header
        className="sticky top-0 z-20 px-4 py-3 lg:px-8"
        style={{
          background: 'var(--card)',
          borderBottom: '1px solid var(--card-border)',
          backdropFilter: 'blur(12px)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: hamburger + title */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex rounded-xl border p-2 lg:hidden"
              style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)', color: 'var(--ink)' }}
              onClick={onOpenSidebar}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
            </button>
            <div>
              <h1 className="page-title text-xl lg:text-2xl">{meta.title}</h1>
              <p className="page-subtitle hidden sm:block">{meta.subtitle}</p>
            </div>
          </div>

          {/* Right: actions */}
          <div className="flex items-center gap-2">
            {/* Search */}
            <GlobalSearch />

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border transition hover:scale-105"
              style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)', color: 'var(--ink)' }}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            {/* Bell */}
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-xl border"
              style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)', color: 'var(--ink)' }}
            >
              <Bell size={15} />
            </button>

            {/* + Add button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAddMenu((v) => !v)}
                className="btn-primary flex items-center gap-1.5 px-3 py-2"
              >
                <Plus size={15} />
                <span className="hidden sm:inline">Add</span>
              </button>

              {showAddMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowAddMenu(false)} />
                  <ul
                    className="absolute right-0 z-40 mt-2 w-48 rounded-2xl py-1.5 shadow-2xl animate-rise"
                    style={{ background: 'var(--card)', border: '1px solid var(--card-border)' }}
                  >
                    {ADD_OPTIONS.map((opt) => (
                      <li key={opt.key}>
                        <button
                          type="button"
                          className="w-full px-4 py-2.5 text-left text-sm font-medium transition hover:opacity-70"
                          style={{ color: 'var(--ink)' }}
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

            {/* Avatar */}
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold text-white shrink-0"
              style={{ background: 'linear-gradient(135deg,#0284c7,#0369a1)' }}
              title={user?.name}
            >
              {initials}
            </div>
          </div>
        </div>
      </header>

      {modalTab && (
        <AddEntityModal defaultTab={modalTab} onClose={() => setModalTab(null)} />
      )}
    </>
  );
}

