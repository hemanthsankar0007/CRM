import { useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';

function getFirstName(fullName) {
  if (!fullName || typeof fullName !== 'string') {
    return 'there';
  }

  const firstName = fullName.trim().split(/\s+/)[0];
  return firstName || 'there';
}

export default function WelcomeBackModal({ open, onClose, userName, workspaceName }) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const firstName = getFirstName(userName);
  const safeWorkspace = workspaceName || 'KlyroCRM Workspace';

  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <section
        className="modal-box crm-welcome-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crm-welcome-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="crm-welcome-modal-content">
          <p className="crm-welcome-kicker">KlyroCRM</p>
          <h2 className="crm-welcome-title" id="crm-welcome-title">
            Welcome back, {firstName}
          </h2>
          <p className="crm-welcome-subtitle">
            You are signed in successfully. Continue to open your workspace.
          </p>

          <div className="crm-welcome-site-block">
            <span className="crm-welcome-site-label">Your workspace</span>
            <div className="crm-welcome-site-chip">
              <span className="crm-welcome-site-name" title={safeWorkspace}>{safeWorkspace}</span>
              <CheckCircle2 size={16} className="crm-welcome-site-icon" aria-hidden="true" />
            </div>
          </div>

          <button type="button" className="btn-primary crm-welcome-continue" onClick={onClose}>
            Continue
          </button>
        </div>
      </section>
    </div>
  );
}
