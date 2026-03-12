import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Mail, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';

const toneOptions = [
  { value: 'friendly', label: 'Friendly' },
  { value: 'professional', label: 'Professional' },
  { value: 'follow-up', label: 'Follow-up' },
  { value: 'proposal reminder', label: 'Proposal reminder' },
];

function toLocalDateTimeInputValue(date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function EmailComposerModal({
  onClose,
  defaultTo = '',
  defaultSubject = '',
  relatedProspectId = null,
  relatedProspectName = '',
  aiContext = null,
}) {
  const { user } = useAuth();
  const { sendEmail, oauthStatus, generateEmailWithAI } = useData();
  const [form, setForm] = useState({
    to: defaultTo,
    subject: defaultSubject,
    body: '',
  });
  const [sendMode, setSendMode] = useState('now');
  const [scheduledAt, setScheduledAt] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [tone, setTone] = useState(aiContext?.tone || 'professional');
  const [error, setError] = useState('');
  // Track only what the user typed before AI generation — not the AI output itself.
  const userNotesRef = useRef('');
  const overlayRef = useRef(null);

  const fallbackName = relatedProspectName?.trim() || defaultTo.split('@')[0] || 'Customer';
  const resolvedAiContext = {
    customerName: aiContext?.customerName?.trim() || fallbackName,
    dealStage: aiContext?.dealStage?.trim() || 'Discussion',
    product: aiContext?.product?.trim() || defaultSubject?.trim() || 'KlyroCRM solution',
    lastInteraction: aiContext?.lastInteraction?.trim() || 'No recent interaction logged.',
  };

  const oauthConnected = oauthStatus?.google?.connected;
  const activeProvider = oauthStatus?.google?.connected
    ? `Gmail (${oauthStatus.google.email})`
    : null;

  useEffect(() => {
    const handler = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleOverlayClick = (event) => {
    if (event.target === overlayRef.current) {
      onClose();
    }
  };

  const set = (key) => (event) => {
    // Capture what the user is typing as their intent notes (subject + body before AI runs).
    const updated = { ...form, [key]: event.target.value };
    userNotesRef.current = [updated.subject?.trim(), updated.body?.trim()].filter(Boolean).join(' | ').slice(0, 490);
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
  };

  const handleSend = async (event) => {
    event.preventDefault();
    setError('');
    let scheduledFor = null;
    if (sendMode === 'schedule') {
      if (!scheduledAt) {
        setError('Select a valid schedule date and time.');
        return;
      }
      const parsed = new Date(scheduledAt);
      if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
        setError('Scheduled time must be in the future.');
        return;
      }
      scheduledFor = parsed.toISOString();
    }
    setSending(true);
    try {
      await sendEmail({
        to: form.to,
        subject: form.subject,
        body: form.body,
        relatedProspectId,
        scheduledFor,
      });
      setSent(true);
      setTimeout(() => onClose(), 1400);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send email');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateWithAI = async () => {
    setError('');
    setGenerating(true);
    // Snapshot user notes at click time, then clear so re-generations use fresh context.
    const userNotes = userNotesRef.current;
    userNotesRef.current = '';
    try {
      const generated = await generateEmailWithAI({
        customerName: resolvedAiContext.customerName,
        dealStage: resolvedAiContext.dealStage,
        product: resolvedAiContext.product,
        lastInteraction: resolvedAiContext.lastInteraction,
        tone,
        userNotes,
        customerId: relatedProspectId || null,
        entityType: 'customer',
      });
      setForm((prev) => ({
        ...prev,
        subject: generated?.subject || prev.subject,
        body: generated?.body || prev.body,
      }));
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : 'Could not generate email');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="modal-overlay" ref={overlayRef} onClick={handleOverlayClick}>
      <div className="modal-box w-full max-w-lg">
        <div
          className="flex items-center justify-between px-6 pb-4 pt-5"
          style={{ borderBottom: '1px solid var(--card-border)' }}
        >
          <div className="flex items-center gap-2">
            <Mail size={16} style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
              Compose Email
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl transition hover:opacity-70"
            style={{ background: 'rgba(100,116,139,0.1)' }}
          >
            <X size={15} style={{ color: 'var(--ink)' }} />
          </button>
        </div>

        {sent ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12">
            <span className="text-3xl">OK</span>
            <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Email queued successfully
            </p>
            {relatedProspectId && (
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Logged to customer timeline.
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-4 p-6">
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                To
              </div>
              <input
                className="field"
                type="email"
                placeholder="recipient@company.com"
                value={form.to}
                onChange={set('to')}
                required
              />
              {relatedProspectName && (
                <p className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  Sending to: <span className="font-semibold">{relatedProspectName}</span>
                </p>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                Subject
              </div>
              {generating ? (
                <div className="field" style={{ height: '38px', background: 'linear-gradient(90deg, rgba(139,92,246,0.10) 25%, rgba(59,130,246,0.18) 50%, rgba(139,92,246,0.10) 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite', borderColor: '#a78bfa' }} />
              ) : (
                <input className="field" placeholder="Quick follow-up" value={form.subject} onChange={set('subject')} required />
              )}
            </div>

            <div className="rounded-xl border px-3 py-3" style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)' }}>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                Send Time
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`crm-chip-btn ${sendMode === 'now' ? 'active' : ''}`}
                  onClick={() => setSendMode('now')}
                  disabled={sending || generating}
                >
                  Send Now
                </button>
                <button
                  type="button"
                  className={`crm-chip-btn ${sendMode === 'schedule' ? 'active' : ''}`}
                  onClick={() => setSendMode('schedule')}
                  disabled={sending || generating}
                >
                  Schedule
                </button>
              </div>
              {sendMode === 'schedule' ? (
                <div className="mt-3">
                  <input
                    className="field"
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(event) => setScheduledAt(event.target.value)}
                    min={toLocalDateTimeInputValue(new Date(Date.now() + 60_000))}
                    required
                  />
                </div>
              ) : null}
            </div>

            <div
              className="rounded-xl border px-3 py-3"
              style={{
                borderColor: generating ? '#a78bfa' : 'var(--card-border)',
                background: generating
                  ? 'linear-gradient(135deg, rgba(139,92,246,0.07) 0%, rgba(59,130,246,0.07) 100%)'
                  : 'var(--bg-soft)',
                transition: 'all 0.4s ease',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  <Sparkles size={12} />
                  AI Email Assistant
                </p>
                <button
                  type="button"
                  onClick={handleGenerateWithAI}
                  disabled={generating || sending}
                  style={{
                    background: generating
                      ? 'linear-gradient(135deg, #7c3aed, #2563eb)'
                      : 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: generating ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: generating ? 'none' : '0 2px 8px rgba(139,92,246,0.35)',
                    opacity: generating ? 0.85 : 1,
                    transition: 'all 0.2s ease',
                  }}
                >
                  {generating ? (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 1s linear infinite' }}>
                        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                      </svg>
                      Generating…
                    </>
                  ) : (
                    <>
                      <Sparkles size={12} />
                      Generate with AI
                    </>
                  )}
                </button>
              </div>

              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                    Tone
                  </div>
                  <select className="field" value={tone} onChange={(event) => setTone(event.target.value)}>
                    {toneOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  <p>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>Customer:</span>{' '}
                    {resolvedAiContext.customerName}
                  </p>
                  <p>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>Deal Stage:</span>{' '}
                    {resolvedAiContext.dealStage}
                  </p>
                  <p>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>Product:</span>{' '}
                    {resolvedAiContext.product}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                Message
              </div>
              {generating ? (
                <div
                  className="field resize-none"
                  style={{
                    height: '144px',
                    background: 'linear-gradient(90deg, rgba(139,92,246,0.10) 25%, rgba(59,130,246,0.18) 50%, rgba(139,92,246,0.10) 75%)',
                    backgroundSize: '200% 100%',
                    animation: 'shimmer 1.4s infinite',
                    borderColor: '#a78bfa',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    color: '#7c3aed',
                    fontSize: '13px',
                    fontWeight: '600',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }}>
                    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                  </svg>
                  AI is writing your email…
                </div>
              ) : (
                <textarea
                  className="field resize-none"
                  rows={6}
                  placeholder={`Hi ${relatedProspectName || 'there'},\n\n`}
                  value={form.body}
                  onChange={set('body')}
                  required
                />
              )}
            </div>

            {!oauthConnected && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                <p className="text-xs text-amber-700">
                  No email provider connected. This will be sent via system mail (SES).{' '}
                  <a href="/settings" className="font-semibold underline">Connect Gmail</a> to send from your own inbox.
                </p>
              </div>
            )}

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
            )}

            <div className="flex items-center justify-between pt-1">
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                {activeProvider ? (
                  <>Via: <span className="font-medium">{activeProvider}</span></>
                ) : (
                  <span className="font-medium" style={{ color: 'var(--ink-muted)' }}>Via: System (SES)</span>
                )}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">
                  Cancel
                </button>
                <button type="submit" className="btn-primary px-4 py-2 text-sm" disabled={sending || generating}>
                  {sending ? 'Sending...' : sendMode === 'schedule' ? 'Schedule Email' : 'Send Email'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
