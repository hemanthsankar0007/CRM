import { Clock3, Eye, Mail, RefreshCcw, Send, Sparkles, Trash2, Upload, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { apiRequest } from '../utils/api';

const TEMPLATE_STORAGE_KEY = 'klyrocrm_email_templates_v1';
const TEMPLATE_VAR_PATTERN = /\{\{\s*([A-Za-z_]\w*)\s*\}\}/g;

const DEFAULT_TEMPLATES = [
  {
    id: 'default-intro',
    name: 'Intro Follow-up',
    subject: 'Quick follow-up from Klyro',
    body: 'Hi {{customer_name}},\n\nI wanted to follow up on our last conversation.\n\nWould this week work for a quick call?\n\nBest regards,',
    isDefault: true,
  },
  {
    id: 'default-proposal',
    name: 'Proposal Reminder',
    subject: 'Checking in on the proposal',
    body: 'Hi {{customer_name}},\n\nJust checking if you had a chance to review the proposal.\n\nHappy to answer any questions.\n\nBest regards,',
    isDefault: true,
  },
];

function splitCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      current += '"';
      index += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }

  values.push(current.trim());
  return values;
}

function parseCsv(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const headers = splitCsvLine(lines[0]).map((header) =>
    header
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_'),
  );

  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] || '';
    });
    return row;
  });
}

function loadCustomTemplates() {
  try {
    const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item?.id && item?.name);
  } catch {
    return [];
  }
}

function saveCustomTemplates(templates) {
  localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templates));
}

function formatAudienceText(count) {
  if (count === 1) return '1 recipient';
  return `${count} recipients`;
}

function toLocalDateTimeInputValue(date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatDateTime(value) {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleString();
}

function toStatusStyle(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'sent') {
    return { bg: '#e8fff4', border: '#8be0b8', text: '#0f766e' };
  }
  if (normalized === 'failed') {
    return { bg: '#fff1f2', border: '#fecdd3', text: '#be123c' };
  }
  if (normalized === 'pending') {
    return { bg: '#fff7ed', border: '#fed7aa', text: '#9a3412' };
  }
  return { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' };
}

function getRecipientCount(payload) {
  const explicitCount = Number(payload?.recipient_count);
  if (Number.isFinite(explicitCount) && explicitCount > 0) {
    return explicitCount;
  }
  const recipients = payload?.to;
  if (Array.isArray(recipients)) return recipients.filter(Boolean).length;
  return recipients ? 1 : 0;
}

function getRecipients(payload) {
  const recipients = payload?.to;
  if (Array.isArray(recipients)) {
    return recipients.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (!recipients) {
    return [];
  }
  return [String(recipients).trim()].filter(Boolean);
}

function htmlToPlainText(value) {
  if (!value) {
    return '';
  }
  return String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceInsensitive(source, fromValue, toValue) {
  const needle = String(fromValue || '').trim();
  if (!needle || needle.length < 2) {
    return source;
  }
  const pattern = new RegExp(escapeRegExp(needle), 'gi');
  return String(source || '').replace(pattern, String(toValue || ''));
}

function buildRecipientVariables(prospect) {
  const first = String(prospect?.firstName || '').trim();
  const last = String(prospect?.lastName || '').trim();
  const full = `${first} ${last}`.trim() || String(prospect?.displayName || '').trim();
  const company =
    String(prospect?.companyName || '').trim() ||
    String(prospect?.company || '').trim() ||
    String(prospect?.organizationName || '').trim();

  return {
    customer_name: full || 'there',
    customer_first_name: first || full || 'there',
    customer_last_name: last,
    company_name: company,
    customer_email: String(prospect?.email || '').trim(),
  };
}

function renderTemplateText(text, variables) {
  if (!text) {
    return '';
  }
  return String(text).replace(TEMPLATE_VAR_PATTERN, (match, key) => {
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey) {
      return match;
    }
    const value = variables?.[normalizedKey];
    return value == null ? match : String(value);
  });
}

function personalizeCampaignText({ text, recipientVariables, primaryVariables, multiRecipient }) {
  const rendered = renderTemplateText(text, recipientVariables);
  if (rendered !== text) {
    return rendered;
  }
  if (!multiRecipient || !primaryVariables) {
    return rendered;
  }

  let personalized = rendered;
  personalized = replaceInsensitive(
    personalized,
    primaryVariables.customer_name,
    recipientVariables.customer_name,
  );
  personalized = replaceInsensitive(
    personalized,
    primaryVariables.customer_first_name,
    recipientVariables.customer_first_name,
  );
  return personalized;
}

export default function EmailCampaignPage() {
  usePageTitle('Email Campaigns');
  const { user, token, isAuthenticated } = useAuth();
  const {
    prospects,
    opportunities,
    addPerson,
    addCompany,
    sendEmail,
    generateEmailWithAI,
    organizations,
    loading,
    refreshData,
  } = useData();

  const [audienceMode, setAudienceMode] = useState('all_leads');
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sendMode, setSendMode] = useState('now');
  const [scheduledAt, setScheduledAt] = useState('');
  const [campaignError, setCampaignError] = useState('');
  const [campaignSuccess, setCampaignSuccess] = useState('');
  const [sending, setSending] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiTone, setAiTone] = useState('professional');
  const [campaignJobs, setCampaignJobs] = useState([]);
  const [campaignJobsLoading, setCampaignJobsLoading] = useState(false);
  const [campaignJobsError, setCampaignJobsError] = useState('');
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [deletingCampaignId, setDeletingCampaignId] = useState('');
  const [campaignActionError, setCampaignActionError] = useState('');

  const [customTemplates, setCustomTemplates] = useState(loadCustomTemplates);
  const [newTemplate, setNewTemplate] = useState({ name: '', subject: '', body: '' });

  const [importEntity, setImportEntity] = useState('leads');
  const [importRows, setImportRows] = useState([]);
  const [importFeedback, setImportFeedback] = useState('');
  const [importing, setImporting] = useState(false);

  const templates = useMemo(() => [...DEFAULT_TEMPLATES, ...customTemplates], [customTemplates]);

  const openDealCustomerIds = useMemo(() => {
    return new Set(
      opportunities
        .filter((deal) => deal.stage !== 'Closed Won' && deal.stage !== 'Closed Lost')
        .map((deal) => deal.customerId)
        .filter(Boolean),
    );
  }, [opportunities]);

  const selectedAudience = useMemo(() => {
    if (audienceMode === 'open_deals') {
      return prospects.filter((prospect) => openDealCustomerIds.has(prospect.id));
    }
    if (audienceMode === 'selected') {
      const selectedSet = new Set(selectedLeadIds);
      return prospects.filter((prospect) => selectedSet.has(prospect.id));
    }
    return prospects;
  }, [audienceMode, openDealCustomerIds, prospects, selectedLeadIds]);

  const reachableAudience = useMemo(
    () =>
      selectedAudience.filter((prospect) => prospect.email).map((prospect) => ({
        ...prospect,
        displayName: `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || prospect.email,
      })),
    [selectedAudience],
  );

  const loadCampaignJobs = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setCampaignJobs([]);
      return;
    }
    setCampaignJobsLoading(true);
    setCampaignJobsError('');
    try {
      const jobs = await apiRequest('/emails/jobs', { token });
      const rows = Array.isArray(jobs) ? jobs : [];
      const filtered = rows.filter((job) => {
        const isCampaignSource = job?.payload?.source === 'email_campaign';
        const isLikelyCampaign =
          String(job?.type || '').toLowerCase() === 'user' &&
          getRecipientCount(job?.payload) > 1;
        return isCampaignSource || isLikelyCampaign;
      });
      setCampaignJobs(filtered.slice(0, 20));
    } catch (error) {
      setCampaignJobsError(error instanceof Error ? error.message : 'Could not load campaign history');
    } finally {
      setCampaignJobsLoading(false);
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    loadCampaignJobs();
  }, [loadCampaignJobs]);

  useEffect(() => {
    if (!selectedCampaign) {
      return undefined;
    }
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        setSelectedCampaign(null);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [selectedCampaign]);

  const ongoingCampaigns = useMemo(
    () => campaignJobs.filter((job) => ['pending', 'queued'].includes(String(job?.status || '').toLowerCase())),
    [campaignJobs],
  );

  const displayCampaigns = useMemo(() => {
    if (ongoingCampaigns.length) {
      return ongoingCampaigns;
    }
    return campaignJobs.slice(0, 10);
  }, [campaignJobs, ongoingCampaigns]);

  const selectedCampaignRecipients = useMemo(
    () => getRecipients(selectedCampaign?.payload),
    [selectedCampaign],
  );

  const selectedCampaignBody = useMemo(
    () => htmlToPlainText(selectedCampaign?.payload?.html_body || ''),
    [selectedCampaign],
  );

  const toggleLead = (prospectId) => {
    setSelectedLeadIds((previous) => {
      const selected = new Set(previous);
      if (selected.has(prospectId)) {
        selected.delete(prospectId);
      } else {
        selected.add(prospectId);
      }
      return Array.from(selected);
    });
  };

  const applyTemplate = (templateId) => {
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;
    setSubject(template.subject);
    setBody(template.body);
  };

  const createTemplate = () => {
    if (!newTemplate.name.trim() || !newTemplate.subject.trim() || !newTemplate.body.trim()) {
      return;
    }
    const created = {
      id: `custom-${Date.now()}`,
      name: newTemplate.name.trim(),
      subject: newTemplate.subject.trim(),
      body: newTemplate.body.trim(),
      isDefault: false,
    };
    const next = [created, ...customTemplates];
    setCustomTemplates(next);
    saveCustomTemplates(next);
    setNewTemplate({ name: '', subject: '', body: '' });
  };

  const deleteTemplate = (templateId) => {
    const next = customTemplates.filter((item) => item.id !== templateId);
    setCustomTemplates(next);
    saveCustomTemplates(next);
  };

  const deleteCampaign = useCallback(
    async (campaignId) => {
      if (!campaignId || !token) {
        return;
      }
      const shouldDelete = window.confirm('Delete this campaign from history?');
      if (!shouldDelete) {
        return;
      }
      setCampaignActionError('');
      setDeletingCampaignId(campaignId);
      try {
        await apiRequest(`/emails/jobs/${campaignId}`, {
          method: 'DELETE',
          token,
        });
        if (selectedCampaign?.id === campaignId) {
          setSelectedCampaign(null);
        }
        await loadCampaignJobs();
        setCampaignSuccess('Campaign deleted.');
      } catch (error) {
        setCampaignActionError(error instanceof Error ? error.message : 'Could not delete campaign.');
      } finally {
        setDeletingCampaignId('');
      }
    },
    [loadCampaignJobs, selectedCampaign, token],
  );

  const generateCampaignWithAI = async () => {
    setCampaignError('');
    const primaryLead = reachableAudience[0];
    if (!primaryLead) {
      setCampaignError('Select at least one lead with a valid email to generate AI content.');
      return;
    }

    const relatedDeal = opportunities.find(
      (deal) =>
        deal.customerId === primaryLead.id &&
        deal.stage !== 'Closed Won' &&
        deal.stage !== 'Closed Lost',
    );

    setAiGenerating(true);
    try {
      const generated = await generateEmailWithAI({
        customerName: primaryLead.displayName || 'Customer',
        dealStage: relatedDeal?.stage || 'Discussion',
        product: 'KlyroCRM solution',
        lastInteraction:
          subject.trim() || body.trim()
            ? `Current draft context: ${subject.trim() || body.trim().slice(0, 80)}`
            : 'No recent interaction logged.',
        tone: aiTone,
        userNotes: body.trim().slice(0, 500),
        customerId: primaryLead.id,
        entityType: 'customer',
      });
      if (generated?.subject) {
        setSubject(generated.subject);
      }
      if (generated?.body) {
        setBody(generated.body);
      }
      setCampaignSuccess('AI draft generated. Review before launching.');
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : 'Could not generate AI campaign draft');
    } finally {
      setAiGenerating(false);
    }
  };

  const launchCampaign = async () => {
    setCampaignError('');
    setCampaignSuccess('');
    if (!subject.trim() || !body.trim()) {
      setCampaignError('Subject and body are required.');
      return;
    }
    let scheduledIso = null;
    let scheduledDate = null;
    if (sendMode === 'schedule') {
      if (!scheduledAt) {
        setCampaignError('Select a valid schedule date and time.');
        return;
      }
      scheduledDate = new Date(scheduledAt);
      if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
        setCampaignError('Scheduled time must be in the future.');
        return;
      }
      scheduledIso = scheduledDate.toISOString();
    }

    const recipientRows = reachableAudience
      .map((prospect) => ({
        prospect,
        email: String(prospect.email || '').trim(),
      }))
      .filter((row) => Boolean(row.email));

    if (!recipientRows.length) {
      setCampaignError('No recipients with valid email found in selected audience.');
      return;
    }

    setSending(true);
    try {
      const recipientTotal = recipientRows.length;
      const isMultiRecipient = recipientTotal > 1;
      const batchId = `campaign-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const primaryVariables = buildRecipientVariables(recipientRows[0]?.prospect);
      const subjectTemplate = subject.trim();
      const bodyTemplate = body.trim();
      const deliveryResults = [];

      for (const row of recipientRows) {
        const recipientVariables = buildRecipientVariables(row.prospect);
        const personalizedSubject = personalizeCampaignText({
          text: subjectTemplate,
          recipientVariables,
          primaryVariables,
          multiRecipient: isMultiRecipient,
        });
        const personalizedBody = personalizeCampaignText({
          text: bodyTemplate,
          recipientVariables,
          primaryVariables,
          multiRecipient: isMultiRecipient,
        });

        try {
          const job = await sendEmail({
            to: [row.email],
            subject: personalizedSubject,
            body: personalizedBody,
            scheduledFor: scheduledIso,
            provider: 'ses',
            extra: {
              source: 'email_campaign',
              audience_mode: audienceMode,
              recipient_count: recipientTotal,
              recipient_email: row.email,
              campaign_batch_id: batchId,
            },
          });
          const status = String(job?.status || '').toLowerCase();
          deliveryResults.push({
            ok: Boolean(job) && status !== 'failed',
            status,
            error: job?.error_message || '',
          });
        } catch (error) {
          deliveryResults.push({
            ok: false,
            status: 'failed',
            error: error instanceof Error ? error.message : 'Could not queue recipient',
          });
        }
      }

      await loadCampaignJobs();

      const deliveredCount = deliveryResults.filter((result) => result.ok).length;
      const failedCount = recipientTotal - deliveredCount;

      if (deliveredCount === 0) {
        const firstError = deliveryResults.find((result) => !result.ok)?.error;
        setCampaignError(firstError || 'Campaign failed before dispatch. Check sender settings.');
        return;
      }

      if (failedCount > 0) {
        setCampaignError(
          `Campaign completed with partial failures: ${deliveredCount}/${recipientTotal} recipients queued.`,
        );
      }

      setCampaignSuccess(
        sendMode === 'schedule'
          ? `Campaign scheduled for ${scheduledDate?.toLocaleString()} (${deliveredCount}/${recipientTotal} recipients).`
          : `Campaign queued for ${deliveredCount} recipient${deliveredCount === 1 ? '' : 's'}.`,
      );
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : 'Could not launch campaign');
    } finally {
      setSending(false);
    }
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCsv(text);
    setImportRows(rows);
    setImportFeedback(rows.length ? `Loaded ${rows.length} rows from CSV.` : 'No rows found in uploaded file.');
  };

  const runImport = async () => {
    if (!importRows.length) {
      setImportFeedback('Upload a CSV file first.');
      return;
    }

    setImporting(true);
    setImportFeedback('');
    let success = 0;
    let failed = 0;
    try {
      const companyNameSet = new Set(organizations.map((item) => item.organizationName?.toLowerCase()).filter(Boolean));

      for (const row of importRows) {
        try {
          if (importEntity === 'leads') {
            const fullName = row.full_name || row.name || row.customer_name || '';
            const email = row.email || '';
            const phone = row.phone || row.phone_number || '';
            const companyName = row.company_name || row.company || '';
            const status = row.status || row.journey_stage || 'New';
            const source = row.source || 'Other';

            if (!fullName.trim()) {
              failed += 1;
              continue;
            }

            await addPerson({
              fullName,
              email,
              phone,
              companyName,
              status,
              source,
              ownerId: user?.id,
              skipRefresh: true,
            });
            success += 1;
          } else {
            const name = row.name || row.company || row.company_name || '';
            if (!name.trim() || companyNameSet.has(name.trim().toLowerCase())) {
              failed += 1;
              continue;
            }
            await addCompany({
              name: name.trim(),
              industry: row.industry || '',
              website: row.website || '',
              workPhone: row.work_phone || row.phone || '',
              address: row.address || '',
              employeeSize: row.employee_size || '',
              ownerId: user?.id,
              customerIds: [],
              skipRefresh: true,
            });
            companyNameSet.add(name.trim().toLowerCase());
            success += 1;
          }
        } catch {
          failed += 1;
        }
      }
      if (success > 0) {
        await refreshData();
      }
      setImportFeedback(`Import completed. Success: ${success}, Failed/Skipped: ${failed}.`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="crm-panel">
        <div className="crm-panel-header">
          <span>Email Campaign Builder</span>
        </div>
        <div className="crm-panel-body space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-xl border p-3" style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)' }}>
              <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Audience Scope</p>
              <p className="mt-1 text-xl font-bold" style={{ color: 'var(--ink)' }}>{selectedAudience.length}</p>
            </article>
            <article className="rounded-xl border p-3" style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)' }}>
              <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Reachable Emails</p>
              <p className="mt-1 text-xl font-bold" style={{ color: 'var(--ink)' }}>{reachableAudience.length}</p>
            </article>
            <article className="rounded-xl border p-3" style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)' }}>
              <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>Send Mode</p>
              <p className="mt-1 text-xl font-bold" style={{ color: 'var(--ink)' }}>{sendMode === 'schedule' ? 'Scheduled' : 'Immediate'}</p>
            </article>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.25fr,1fr]">
            <div className="space-y-4 rounded-xl border p-4" style={{ borderColor: 'var(--card-border)' }}>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Audience
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`crm-chip-btn ${audienceMode === 'all_leads' ? 'active' : ''}`}
                    onClick={() => setAudienceMode('all_leads')}
                  >
                    All Leads
                  </button>
                  <button
                    type="button"
                    className={`crm-chip-btn ${audienceMode === 'open_deals' ? 'active' : ''}`}
                    onClick={() => setAudienceMode('open_deals')}
                  >
                    Open Deals
                  </button>
                  <button
                    type="button"
                    className={`crm-chip-btn ${audienceMode === 'selected' ? 'active' : ''}`}
                    onClick={() => setAudienceMode('selected')}
                  >
                    Selected Leads
                  </button>
                </div>
                <p className="mt-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  {formatAudienceText(reachableAudience.length)} with valid email in current scope.
                </p>
              </div>

              {audienceMode === 'selected' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                    Choose Leads
                  </label>
                  <div className="max-h-44 overflow-y-auto rounded-xl border p-2" style={{ borderColor: 'var(--card-border)' }}>
                    {prospects.map((prospect) => {
                      const label =
                        `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || prospect.email || 'Unnamed';
                      return (
                        <label key={prospect.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={selectedLeadIds.includes(prospect.id)}
                            onChange={() => toggleLead(prospect.id)}
                          />
                          <span style={{ color: 'var(--ink)' }}>{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                    Subject
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      className="field py-1 text-xs"
                      style={{ minHeight: '2rem' }}
                      value={aiTone}
                      onChange={(event) => setAiTone(event.target.value)}
                    >
                      <option value="professional">Professional</option>
                      <option value="friendly">Friendly</option>
                      <option value="follow-up">Follow-up</option>
                      <option value="proposal reminder">Proposal Reminder</option>
                    </select>
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1.5 text-xs"
                      style={{ minHeight: '2rem' }}
                      onClick={generateCampaignWithAI}
                      disabled={aiGenerating || loading || !reachableAudience.length}
                    >
                      <Sparkles size={13} />
                      {aiGenerating ? 'Generating...' : 'Generate with AI'}
                    </button>
                  </div>
                </div>
                <input className="field" value={subject} onChange={(event) => setSubject(event.target.value)} />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Email Body
                </label>
                <textarea
                  className="field min-h-32 resize-y"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
              </div>

              <div className="rounded-xl border p-3" style={{ borderColor: 'var(--card-border)', background: 'var(--bg-soft)' }}>
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  <Send size={13} />
                  Campaign Delivery
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`crm-chip-btn ${sendMode === 'now' ? 'active' : ''}`}
                    onClick={() => setSendMode('now')}
                  >
                    Send Now
                  </button>
                  <button
                    type="button"
                    className={`crm-chip-btn ${sendMode === 'schedule' ? 'active' : ''}`}
                    onClick={() => setSendMode('schedule')}
                  >
                    Schedule
                  </button>
                </div>
                {sendMode === 'schedule' && (
                  <div className="mt-3">
                    <input
                      className="field"
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(event) => setScheduledAt(event.target.value)}
                      min={toLocalDateTimeInputValue(new Date(Date.now() + 60_000))}
                    />
                  </div>
                )}
              </div>

              {campaignError && (
                <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {campaignError}
                </p>
              )}
              {campaignSuccess && (
                <p className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                  {campaignSuccess}
                </p>
              )}

              <div className="flex justify-end">
                <button type="button" className="btn-primary" onClick={launchCampaign} disabled={sending || loading}>
                  {sending ? 'Queueing...' : 'Launch Campaign'}
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <section className="rounded-xl border p-4" style={{ borderColor: 'var(--card-border)' }}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>Ongoing Campaigns</h3>
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                    style={{ minHeight: '2rem' }}
                    onClick={loadCampaignJobs}
                    disabled={campaignJobsLoading}
                  >
                    <RefreshCcw size={12} />
                    {campaignJobsLoading ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
                {campaignJobsError && (
                  <p className="mb-2 rounded border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
                    {campaignJobsError}
                  </p>
                )}
                {campaignActionError && (
                  <p className="mb-2 rounded border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
                    {campaignActionError}
                  </p>
                )}
                {!campaignJobs.length && !campaignJobsLoading ? (
                  <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                    No campaigns yet.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {displayCampaigns.map((job) => {
                      const statusPalette = toStatusStyle(job.status);
                      const recipientCount = getRecipientCount(job.payload);
                      const errorMessage = String(job?.error_message || '').trim();
                      return (
                        <article
                          key={job.id}
                          className="cursor-pointer rounded-lg border p-2.5"
                          style={{ borderColor: 'var(--card-border)' }}
                          onClick={() => setSelectedCampaign(job)}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                                {job?.payload?.subject || 'Campaign'}
                              </p>
                              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                                {recipientCount} recipient{recipientCount === 1 ? '' : 's'} - {formatDateTime(job.created_at)}
                              </p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span
                                className="rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                                style={{
                                  borderColor: statusPalette.border,
                                  background: statusPalette.bg,
                                  color: statusPalette.text,
                                }}
                              >
                                {String(job.status || 'queued')}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  className="btn-secondary px-2 py-1 text-[11px]"
                                  style={{ minHeight: '1.7rem' }}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setSelectedCampaign(job);
                                  }}
                                >
                                  <Eye size={11} />
                                  View
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary px-2 py-1 text-[11px]"
                                  style={{ minHeight: '1.7rem', color: '#be123c' }}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    deleteCampaign(job.id);
                                  }}
                                  disabled={deletingCampaignId === job.id}
                                >
                                  <Trash2 size={11} />
                                  {deletingCampaignId === job.id ? 'Deleting...' : 'Delete'}
                                </button>
                              </div>
                            </div>
                          </div>
                          {job?.scheduled_for && (
                            <p className="mt-1.5 flex items-center gap-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                              <Clock3 size={11} />
                              Scheduled: {formatDateTime(job.scheduled_for)}
                            </p>
                          )}
                          {errorMessage && (
                            <p className="mt-1.5 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
                              {errorMessage}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
                {ongoingCampaigns.length > 0 && (
                  <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {ongoingCampaigns.length} campaign{ongoingCampaigns.length === 1 ? '' : 's'} currently in queue.
                  </p>
                )}
                {ongoingCampaigns.length === 0 && campaignJobs.length > 0 && (
                  <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    No active queued campaigns right now. Showing recent campaign history.
                  </p>
                )}
              </section>

              <section className="rounded-xl border p-4" style={{ borderColor: 'var(--card-border)' }}>
                <h3 className="mb-3 text-sm font-semibold" style={{ color: 'var(--ink)' }}>Email Templates</h3>
                <div className="space-y-2">
                  {templates.map((template) => (
                    <div key={template.id} className="rounded-lg border p-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                      <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                        {template.name}
                        {template.isDefault ? ' (Default)' : ''}
                      </p>
                      <p style={{ color: 'var(--ink-muted)' }}>{template.subject}</p>
                      <div className="mt-2 flex gap-2">
                        <button type="button" className="btn-secondary px-3 py-1.5 text-xs" style={{ minHeight: '2rem' }} onClick={() => applyTemplate(template.id)}>
                          Use
                        </button>
                        {!template.isDefault && (
                          <button
                            type="button"
                            className="btn-secondary px-3 py-1.5 text-xs"
                            style={{ minHeight: '2rem' }}
                            onClick={() => deleteTemplate(template.id)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 space-y-2">
                  <input
                    className="field"
                    placeholder="Template name"
                    value={newTemplate.name}
                    onChange={(event) => setNewTemplate((prev) => ({ ...prev, name: event.target.value }))}
                  />
                  <input
                    className="field"
                    placeholder="Template subject"
                    value={newTemplate.subject}
                    onChange={(event) => setNewTemplate((prev) => ({ ...prev, subject: event.target.value }))}
                  />
                  <textarea
                    className="field min-h-24 resize-y"
                    placeholder="Template body"
                    value={newTemplate.body}
                    onChange={(event) => setNewTemplate((prev) => ({ ...prev, body: event.target.value }))}
                  />
                  <button type="button" className="btn-primary w-full" onClick={createTemplate}>
                    Save Template
                  </button>
                </div>
              </section>

              <section className="rounded-xl border p-4" style={{ borderColor: 'var(--card-border)' }}>
                <h3 className="mb-3 text-sm font-semibold" style={{ color: 'var(--ink)' }}>Bulk Import</h3>
                <div className="space-y-2">
                  <select className="field" value={importEntity} onChange={(event) => setImportEntity(event.target.value)}>
                    <option value="leads">Import Leads</option>
                    <option value="companies">Import Companies</option>
                  </select>
                  <label className="btn-secondary w-full cursor-pointer justify-center">
                    <Upload size={14} />
                    Upload CSV
                    <input type="file" accept=".csv,text/csv" hidden onChange={handleImportFile} />
                  </label>
                  <button type="button" className="btn-primary w-full" onClick={runImport} disabled={importing}>
                    {importing ? 'Importing...' : 'Run Import'}
                  </button>
                  <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                    Leads CSV columns: `full_name,email,phone,company_name,status,source`<br />
                    Companies CSV columns: `name,industry,website,work_phone,address,employee_size`
                  </p>
                  {importFeedback && (
                    <p className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs" style={{ color: 'var(--ink)' }}>
                      {importFeedback}
                    </p>
                  )}
                  {importRows.length > 0 && (
                    <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                      Preview loaded rows: {importRows.length}
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      </section>

      <section className="crm-panel">
        <div className="crm-panel-header">
          <span>Quick Links</span>
        </div>
        <div className="crm-panel-body">
          <div className="flex flex-wrap gap-3">
            <Link to="/automation" className="btn-secondary">
              <Send size={14} /> Automation Flows
            </Link>
            <Link to="/prospects" className="btn-secondary">
              <Users size={14} /> Leads
            </Link>
            <Link to="/settings" className="btn-secondary">
              <Mail size={14} /> Sender Settings
            </Link>
          </div>
        </div>
      </section>

      {selectedCampaign && (
        <div className="modal-overlay" onClick={() => setSelectedCampaign(null)}>
          <div
            className="modal-box w-full"
            style={{ maxWidth: '860px' }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4" style={{ borderColor: 'var(--card-border)' }}>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
                  Campaign Details
                </p>
                <h3 className="mt-1 truncate text-lg font-bold" style={{ color: 'var(--ink)' }}>
                  {selectedCampaign?.payload?.subject || 'Campaign'}
                </h3>
              </div>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                style={{ minHeight: '2rem' }}
                onClick={() => setSelectedCampaign(null)}
              >
                <X size={13} />
                Close
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                  <p style={{ color: 'var(--ink-muted)' }}>Status</p>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{String(selectedCampaign.status || '-').toUpperCase()}</p>
                </article>
                <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                  <p style={{ color: 'var(--ink-muted)' }}>Provider</p>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{String(selectedCampaign.provider || 'ses').toUpperCase()}</p>
                </article>
                <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                  <p style={{ color: 'var(--ink-muted)' }}>Recipients</p>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{selectedCampaignRecipients.length}</p>
                </article>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                  <p style={{ color: 'var(--ink-muted)' }}>Created At</p>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{formatDateTime(selectedCampaign.created_at)}</p>
                </article>
                <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                  <p style={{ color: 'var(--ink-muted)' }}>Scheduled For</p>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>{formatDateTime(selectedCampaign.scheduled_for)}</p>
                </article>
              </div>

              <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                <p className="mb-1" style={{ color: 'var(--ink-muted)' }}>Recipient Emails</p>
                {!selectedCampaignRecipients.length ? (
                  <p style={{ color: 'var(--ink)' }}>No recipients captured.</p>
                ) : (
                  <div className="max-h-24 overflow-y-auto">
                    {selectedCampaignRecipients.map((email) => (
                      <p key={email} className="truncate py-0.5" style={{ color: 'var(--ink)' }}>{email}</p>
                    ))}
                  </div>
                )}
              </article>

              <article className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--card-border)' }}>
                <p className="mb-1" style={{ color: 'var(--ink-muted)' }}>Campaign Body</p>
                <div className="max-h-48 overflow-y-auto whitespace-pre-wrap pr-1 text-sm" style={{ color: 'var(--ink)' }}>
                  {selectedCampaignBody || '-'}
                </div>
              </article>

              {selectedCampaign?.error_message && (
                <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {selectedCampaign.error_message}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
