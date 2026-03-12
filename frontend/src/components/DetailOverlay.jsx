import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export default function DetailOverlay({
  isOpen,
  onClose,
  title,
  subtitle = '',
  actions = null,
  width = 1120,
  children,
}) {
  const panelRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const panelElement = panelRef.current;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const getFocusableElements = () => {
      if (!panelElement) {
        return [];
      }
      const selectors = [
        'button:not([disabled])',
        '[href]',
        'input:not([disabled]):not([type="hidden"])',
        'select:not([disabled])',
        'textarea:not([disabled])',
        '[tabindex]:not([tabindex="-1"])',
      ];
      return Array.from(panelElement.querySelectorAll(selectors.join(',')));
    };

    const focusInitialElement = () => {
      if (!panelElement) {
        return;
      }
      const preferredControl = panelElement.querySelector(
        'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
      );
      const fallback = getFocusableElements()[0];
      const target = preferredControl || fallback || panelElement;
      if (target instanceof HTMLElement) {
        target.focus();
      }
    };

    const onEscape = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusableElements = getFocusableElements();
      if (!focusableElements.length) {
        event.preventDefault();
        panelElement?.focus();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey) {
        if (activeElement === firstElement || !panelElement?.contains(activeElement)) {
          event.preventDefault();
          lastElement.focus();
        }
        return;
      }

      if (activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(focusInitialElement);
    window.addEventListener('keydown', onEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onEscape);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="crm-detail-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Details'}
    >
      <aside
        ref={panelRef}
        className="crm-detail-overlay-panel"
        style={{ '--crm-detail-width': `${width}px` }}
        tabIndex={-1}
      >
        <header className="crm-detail-overlay-header">
          <div>
            <p className="crm-detail-overlay-kicker">CRM Details</p>
            <h2 className="crm-detail-overlay-title">{title || 'Details'}</h2>
            {subtitle ? <p className="crm-detail-overlay-subtitle">{subtitle}</p> : null}
          </div>
          <div className="crm-detail-overlay-header-actions">
            {actions}
            <button type="button" className="btn-secondary" onClick={onClose}>
              <X size={14} />
              Close
            </button>
          </div>
        </header>
        <div className="crm-detail-overlay-content">{children}</div>
      </aside>
    </div>
  );
}
