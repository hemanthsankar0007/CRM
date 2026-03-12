import { Briefcase, Building2, Search, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';

function highlight(text, query) {
  if (!query || !text) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-sky-100 text-sky-800 rounded px-0.5">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { prospects, organizations, opportunities } = useData();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef(null);
  const containerRef = useRef(null);

  const q = query.trim().toLowerCase();

  const matchedCustomers = q
    ? prospects
        .filter((p) => {
          const full = `${p.firstName || ''} ${p.lastName || ''}`.toLowerCase();
          return full.includes(q) || (p.email || '').toLowerCase().includes(q);
        })
        .slice(0, 4)
    : [];

  const matchedDeals = q
    ? opportunities
        .filter((o) => (o.opportunityName || '').toLowerCase().includes(q))
        .slice(0, 4)
    : [];

  const matchedCompanies = q
    ? organizations
        .filter((org) => (org.organizationName || '').toLowerCase().includes(q))
        .slice(0, 4)
    : [];

  const hasResults = matchedCustomers.length || matchedDeals.length || matchedCompanies.length;

  // Close on click-outside
  useEffect(() => {
    function onMouseDown(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Keyboard shortcut: Cmd/Ctrl + K
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  function go(path) {
    navigate(path);
    setQuery('');
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative hidden md:block">
      <label
        className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-all"
        style={{
          borderColor: open ? 'var(--accent)' : 'var(--card-border)',
          background: 'var(--bg-soft)',
          color: 'var(--ink-muted)',
          boxShadow: open ? '0 0 0 3px color-mix(in oklab,var(--accent) 15%,transparent)' : 'none',
        }}
      >
        <Search size={14} className="shrink-0" />
        <input
          ref={inputRef}
          className="w-36 bg-transparent outline-none lg:w-52"
          placeholder="Search… ⌘K"
          value={query}
          style={{ color: 'var(--ink)' }}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); inputRef.current?.focus(); }}
            className="opacity-50 hover:opacity-100 transition"
          >
            <X size={12} />
          </button>
        )}
      </label>

      {open && q && (
        <div
          className="absolute left-0 top-full z-50 mt-2 w-80 rounded-2xl shadow-2xl animate-rise overflow-hidden"
          style={{ background: 'var(--card)', border: '1px solid var(--card-border)' }}
        >
          {!hasResults ? (
            <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
              No results for <strong style={{ color: 'var(--ink)' }}>"{query}"</strong>
            </p>
          ) : (
            <div className="max-h-[26rem] overflow-y-auto py-1.5">
              {/* Customers */}
              {matchedCustomers.length > 0 && (
                <section>
                  <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-muted)' }}>
                    Customers
                  </p>
                  {matchedCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:opacity-80"
                      style={{ color: 'var(--ink)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-soft)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      onClick={() => go('/prospects')}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white text-xs font-bold"
                        style={{ background: 'linear-gradient(135deg,#0284c7,#0369a1)' }}
                      >
                        <User size={12} />
                      </span>
                      <div>
                        <p className="font-semibold leading-tight">
                          {highlight(`${c.firstName} ${c.lastName || ''}`.trim(), query)}
                        </p>
                        {c.email && (
                          <p className="text-xs opacity-60">{c.email}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </section>
              )}

              {/* Deals */}
              {matchedDeals.length > 0 && (
                <section>
                  <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-muted)' }}>
                    Deals
                  </p>
                  {matchedDeals.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:opacity-80"
                      style={{ color: 'var(--ink)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-soft)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      onClick={() => go('/opportunities')}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white text-xs font-bold"
                        style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)' }}
                      >
                        <Briefcase size={12} />
                      </span>
                      <div>
                        <p className="font-semibold leading-tight">
                          {highlight(d.opportunityName, query)}
                        </p>
                        <p className="text-xs opacity-60">{d.stage}</p>
                      </div>
                    </button>
                  ))}
                </section>
              )}

              {/* Companies */}
              {matchedCompanies.length > 0 && (
                <section>
                  <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-muted)' }}>
                    Companies
                  </p>
                  {matchedCompanies.map((org) => (
                    <button
                      key={org.id}
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:opacity-80"
                      style={{ color: 'var(--ink)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-soft)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      onClick={() => go('/organizations')}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white text-xs font-bold"
                        style={{ background: 'linear-gradient(135deg,#059669,#047857)' }}
                      >
                        <Building2 size={12} />
                      </span>
                      <div>
                        <p className="font-semibold leading-tight">
                          {highlight(org.organizationName, query)}
                        </p>
                        {org.industry && <p className="text-xs opacity-60">{org.industry}</p>}
                      </div>
                    </button>
                  ))}
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
