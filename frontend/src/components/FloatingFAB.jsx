import { Briefcase, Building2, CalendarPlus, Mail, Plus, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import AddEntityModal from './AddEntityModal';
import EmailComposerModal from './EmailComposerModal';

const ACTIONS = [
  { key: 'followup', label: 'Schedule Follow-up', icon: CalendarPlus, color: '#f59e0b' },
  { key: 'deal', label: 'New Deal', icon: Briefcase, color: '#7c3aed' },
  { key: 'company', label: 'New Company', icon: Building2, color: '#059669' },
  { key: 'person', label: 'New Customer', icon: User, color: '#0284c7' },
  { key: 'email', label: 'Send Email', icon: Mail, color: '#0ea5e9' },
];

export default function FloatingFAB() {
  const [open, setOpen] = useState(false);
  const [modalTab, setModalTab] = useState(null);
  const [showEmail, setShowEmail] = useState(false);
  const ref = useRef(null);

  // Close on click outside
  useEffect(() => {
    function onMouseDown(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  function handleAction(key) {
    setOpen(false);
    if (key === 'email') {
      setShowEmail(true);
    } else {
      setModalTab(key);
    }
  }

  return (
    <>
      <div
        ref={ref}
        className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2"
        style={{ pointerEvents: 'none' }}
      >
        {/* Action buttons — visible when open */}
        {ACTIONS.map((action, i) => {
          const Icon = action.icon;
          return (
            <div
              key={action.key}
              className="flex items-center gap-2.5 transition-all duration-200"
              style={{
                opacity: open ? 1 : 0,
                transform: open ? 'translateY(0) scale(1)' : `translateY(${(ACTIONS.length - i) * 8}px) scale(0.85)`,
                transitionDelay: open ? `${(ACTIONS.length - 1 - i) * 40}ms` : '0ms',
                pointerEvents: open ? 'auto' : 'none',
              }}
            >
              <span
                className="rounded-xl px-3 py-1.5 text-xs font-semibold shadow-md"
                style={{ background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--card-border)' }}
              >
                {action.label}
              </span>
              <button
                type="button"
                onClick={() => handleAction(action.key)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white shadow-lg transition hover:scale-110 active:scale-95"
                style={{ background: action.color }}
                title={action.label}
              >
                <Icon size={15} />
              </button>
            </div>
          );
        })}

        {/* Main FAB */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-14 w-14 items-center justify-center rounded-full text-white shadow-2xl transition-all duration-300 hover:scale-110 active:scale-95"
          style={{
            background: open
              ? 'linear-gradient(135deg,#64748b,#475569)'
              : 'linear-gradient(135deg,#2E7BFF,#1E6FFF)',
            boxShadow: '0 8px 32px -8px rgba(30,111,255,0.6)',
            pointerEvents: 'auto',
          }}
          aria-label={open ? 'Close quick actions' : 'Quick actions'}
        >
          <span
            className="transition-transform duration-300"
            style={{ transform: open ? 'rotate(45deg)' : 'rotate(0deg)' }}
          >
            {open ? <X size={22} /> : <Plus size={22} />}
          </span>
        </button>
      </div>

      {modalTab && (
        <AddEntityModal defaultTab={modalTab} onClose={() => setModalTab(null)} />
      )}
      {showEmail && (
        <EmailComposerModal onClose={() => setShowEmail(false)} />
      )}
    </>
  );
}
