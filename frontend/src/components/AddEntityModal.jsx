import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Lock, Search, Sparkles, X } from 'lucide-react';
import AssigneePicker from './AssigneePicker';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { opportunityStages, prospectSources } from '../utils/constants';
import LockedFeatureBadge from './LockedFeatureBadge';

const TABS = [
  { key: 'person', label: 'Customer' },
  { key: 'company', label: 'Company' },
  { key: 'deal', label: 'Deal' },
  { key: 'followup', label: 'Follow-up' },
  { key: 'support', label: 'Support Case' },
];

const PERSON_STATUSES = ['New', 'Engaged', 'Qualified', 'Proposal Sent', 'Won', 'Lost'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const REPEAT_OPTIONS = ['None', 'Daily', 'Every 3 Days', 'Weekly', 'Monthly'];
const COUNTRY_DIAL_CODES = [
  { code: '+1', label: 'United States (+1)' },
  { code: '+44', label: 'United Kingdom (+44)' },
  { code: '+91', label: 'India (+91)' },
  { code: '+61', label: 'Australia (+61)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'UAE (+971)' },
];
const EMPLOYEE_SIZE_OPTIONS = ['0-50', '50-100', '100-250', '250-500', '500-1000', '1000+'];

function composePhoneNumber(countryCode, phoneLocal) {
  const local = String(phoneLocal || '').trim();
  if (!local) return '';
  const prefix = String(countryCode || '').trim();
  return prefix ? `${prefix} ${local}` : local;
}

function Field({ label, helper, children }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
        {label}
      </div>
      {children}
      {helper ? (
        <p className="mt-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
          {helper}
        </p>
      ) : null}
    </div>
  );
}

function ErrorText({ text }) {
  if (!text) {
    return null;
  }
  return <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{text}</p>;
}

function FormSection({ title, subtitle, children }) {
  return (
    <section
      className="space-y-3 rounded-2xl border p-4"
      style={{
        borderColor: 'var(--card-border)',
        background:
          'linear-gradient(180deg, color-mix(in oklab, var(--card) 90%, var(--bg-soft) 10%), color-mix(in oklab, var(--card) 96%, transparent 4%))',
      }}
    >
      <div>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
          {title}
        </h3>
        {subtitle ? (
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function CompanyNameCombobox({ organizations, value, onChange }) {
  const [query, setQuery] = useState(value || '');
  const [open, setOpen] = useState(false);
  const comboboxRef = useRef(null);

  useEffect(() => {
    setQuery(value || '');
  }, [value]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (!comboboxRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalizedQuery) {
      return organizations.slice(0, 6);
    }
    return organizations
      .filter((organization) => organization.organizationName?.toLowerCase().includes(normalizedQuery))
      .slice(0, 6);
  }, [normalizedQuery, organizations]);

  const exactMatch = useMemo(
    () =>
      organizations.find(
        (organization) => organization.organizationName?.toLowerCase() === normalizedQuery,
      ) || null,
    [normalizedQuery, organizations],
  );

  const canCreate = Boolean(query.trim()) && !exactMatch;

  const selectExisting = (organizationName) => {
    setQuery(organizationName);
    onChange(organizationName);
    setOpen(false);
  };

  const createNew = () => {
    const nextValue = query.trim();
    if (!nextValue) {
      return;
    }
    setQuery(nextValue);
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <div className="relative" ref={comboboxRef}>
      <div className="relative">
        <Building2
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--ink-muted)' }}
        />
        <input
          className="field pl-9 pr-9"
          placeholder="Select existing or type new company"
          value={query}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            onChange(next);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          autoComplete="off"
        />
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--ink-muted)' }}
        />
      </div>
      {open && (
        <div
          className="absolute z-20 mt-1.5 w-full overflow-hidden rounded-xl border shadow-2xl"
          style={{ background: 'var(--card)', borderColor: 'var(--card-border)' }}
        >
          <div
            className="flex items-center gap-1.5 border-b px-3 py-2 text-xs"
            style={{ borderColor: 'var(--card-border)', color: 'var(--ink-muted)' }}
          >
            <Search size={12} />
            Existing companies
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {filtered.map((organization) => (
              <li key={organization.id}>
                <button
                  type="button"
                  onClick={() => selectExisting(organization.organizationName)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-slate-50"
                  style={{ color: 'var(--ink)' }}
                >
                  <span>{organization.organizationName}</span>
                  {organization.organizationName.toLowerCase() === normalizedQuery ? (
                    <Check size={14} style={{ color: 'var(--accent)' }} />
                  ) : null}
                </button>
              </li>
            ))}
            {!filtered.length ? (
              <li className="px-3 py-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                No matches found.
              </li>
            ) : null}
          </ul>
          {canCreate ? (
            <button
              type="button"
              onClick={createNew}
              className="flex w-full items-center gap-2 border-t px-3 py-2 text-left text-sm font-medium transition hover:bg-sky-50"
              style={{ color: 'var(--accent)', borderColor: 'var(--card-border)' }}
            >
              <Sparkles size={13} />
              Create "{query.trim()}" as new company
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function PersonForm({ onClose, user, organizations, users }) {
  const { addPerson } = useData();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phoneCountry: '+1',
    phoneLocal: '',
    companyName: '',
    status: 'New',
    source: 'Website',
    ownerId: user?.id || '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await addPerson({
        ...form,
        phone: composePhoneNumber(form.phoneCountry, form.phoneLocal),
        ownerId: form.ownerId || user?.id,
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add customer');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormSection title="Contact Details" subtitle="Capture the customer and attach them to the right company.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full Name *">
            <input
              className="field"
              placeholder="Maya Iyer"
              value={form.fullName}
              onChange={set('fullName')}
              required
            />
          </Field>
          <Field label="Email">
            <input
              className="field"
              type="email"
              placeholder="maya@company.com"
              value={form.email}
              onChange={set('email')}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone">
            <div className="grid grid-cols-[minmax(0,0.48fr),minmax(0,1fr)] gap-2">
              <select className="field" value={form.phoneCountry} onChange={set('phoneCountry')}>
                {COUNTRY_DIAL_CODES.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.label}
                  </option>
                ))}
              </select>
              <input
                className="field"
                placeholder="Phone number"
                value={form.phoneLocal}
                onChange={set('phoneLocal')}
              />
            </div>
          </Field>
          <Field
            label="Journey Stage"
            helper="Use this to place customer in your sales flow."
          >
            <select className="field" value={form.status} onChange={set('status')}>
              {PERSON_STATUSES.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Lead Source">
          <select className="field" value={form.source} onChange={set('source')}>
            {prospectSources.map((source) => (
              <option key={source}>{source}</option>
            ))}
          </select>
        </Field>

        <Field label="Assigned Owner">
          <select className="field" value={form.ownerId} onChange={set('ownerId')}>
            <option value="">Current user</option>
            {users.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.role})
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Company"
          helper={form.companyName ? 'If this company exists, it will be linked. Otherwise a new one is created.' : ''}
        >
          <CompanyNameCombobox
            organizations={organizations}
            value={form.companyName}
            onChange={(companyName) => setForm((prev) => ({ ...prev, companyName }))}
          />
        </Field>
      </FormSection>

      <ErrorText text={error} />

      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary min-w-36" disabled={submitting}>
          {submitting ? 'Adding...' : 'Add Customer'}
        </button>
      </div>
    </form>
  );
}

function CompanyForm({ onClose, user, prospects }) {
  const { addCompany } = useData();
  const [form, setForm] = useState({
    name: '',
    industry: '',
    website: '',
    workPhoneCountry: '+1',
    workPhoneLocal: '',
    address: '',
    employeeSize: '',
    customerIds: [],
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const toggleCustomer = (customerId) => {
    setForm((prev) => {
      const selected = new Set(prev.customerIds || []);
      if (selected.has(customerId)) {
        selected.delete(customerId);
      } else {
        selected.add(customerId);
      }
      return { ...prev, customerIds: Array.from(selected) };
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await addCompany({
        ...form,
        workPhone: composePhoneNumber(form.workPhoneCountry, form.workPhoneLocal),
        ownerId: user?.id,
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add company');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormSection title="Company Profile" subtitle="Create a clean company record for pipeline linking.">
        <Field label="Company Name *">
          <input className="field" placeholder="Acme Corp" value={form.name} onChange={set('name')} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Industry">
            <input className="field" placeholder="SaaS, FinTech" value={form.industry} onChange={set('industry')} />
          </Field>
          <Field label="Website">
            <input className="field" placeholder="https://acme.com" value={form.website} onChange={set('website')} />
          </Field>
        </div>
        <Field label="Work Phone">
          <div className="grid grid-cols-[minmax(0,0.48fr),minmax(0,1fr)] gap-2">
            <select className="field" value={form.workPhoneCountry} onChange={set('workPhoneCountry')}>
              {COUNTRY_DIAL_CODES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.label}
                </option>
              ))}
            </select>
            <input
              className="field"
              placeholder="Work phone number"
              value={form.workPhoneLocal}
              onChange={set('workPhoneLocal')}
            />
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Employee Size">
            <select className="field" value={form.employeeSize} onChange={set('employeeSize')}>
              <option value="">Select size</option>
              {EMPLOYEE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Address">
            <input
              className="field"
              placeholder="Street, city, state, country"
              value={form.address}
              onChange={set('address')}
            />
          </Field>
        </div>
        <Field label="Linked Customers" helper="Select existing customers that belong to this company.">
          <div className="max-h-32 overflow-y-auto rounded-xl border p-2" style={{ borderColor: 'var(--card-border)' }}>
            {!prospects.length ? (
              <p className="px-1 py-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                No customers available.
              </p>
            ) : (
              prospects.map((prospect) => {
                const label =
                  `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() || prospect.email || 'Unnamed';
                return (
                  <label
                    key={prospect.id}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"
                    style={{ color: 'var(--ink)' }}
                  >
                    <input
                      type="checkbox"
                      checked={form.customerIds.includes(prospect.id)}
                      onChange={() => toggleCustomer(prospect.id)}
                    />
                    <span>{label}</span>
                  </label>
                );
              })
            )}
          </div>
        </Field>
      </FormSection>
      <ErrorText text={error} />
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary min-w-36" disabled={submitting}>
          {submitting ? 'Adding...' : 'Add Company'}
        </button>
      </div>
    </form>
  );
}

function CompanyCombobox({ organizations, value, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const comboboxRef = useRef(null);

  useEffect(() => {
    if (!value) {
      setQuery('');
      return;
    }
    if (value.startsWith('__new__:')) {
      setQuery(value.replace('__new__:', ''));
      return;
    }
    const selected = organizations.find((organization) => organization.id === value);
    if (selected) {
      setQuery(selected.organizationName);
    }
  }, [organizations, value]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (!comboboxRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const filtered = normalizedQuery
    ? organizations
        .filter((organization) => organization.organizationName?.toLowerCase().includes(normalizedQuery))
        .slice(0, 6)
    : organizations.slice(0, 6);

  const canCreate =
    Boolean(query.trim()) &&
    !organizations.some(
      (organization) => organization.organizationName?.toLowerCase() === normalizedQuery,
    );

  const pick = (organization) => {
    onChange(organization.id);
    setQuery(organization.organizationName);
    setOpen(false);
  };

  return (
    <div className="relative" ref={comboboxRef}>
      <div className="relative">
        <Building2
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--ink-muted)' }}
        />
        <input
          className="field pl-9 pr-9"
          placeholder="Select existing or type new company"
          value={query}
          onChange={(event) => {
            const nextValue = event.target.value;
            setQuery(nextValue);
            onChange(nextValue ? `__new__:${nextValue}` : '');
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          autoComplete="off"
        />
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--ink-muted)' }}
        />
      </div>
      {open && (
        <div
          className="absolute z-20 mt-1.5 w-full overflow-hidden rounded-xl border shadow-xl"
          style={{ background: 'var(--card)', borderColor: 'var(--card-border)' }}
        >
          <div
            className="flex items-center gap-1.5 border-b px-3 py-2 text-xs"
            style={{ borderColor: 'var(--card-border)', color: 'var(--ink-muted)' }}
          >
            <Search size={12} />
            Existing companies
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {filtered.map((organization) => (
              <li key={organization.id}>
                <button
                  type="button"
                  onClick={() => pick(organization)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-slate-50"
                  style={{ color: 'var(--ink)' }}
                >
                  <span>{organization.organizationName}</span>
                  {organization.organizationName.toLowerCase() === normalizedQuery ? (
                    <Check size={14} style={{ color: 'var(--accent)' }} />
                  ) : null}
                </button>
              </li>
            ))}
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                No matches found.
              </li>
            ) : null}
          </ul>
          {canCreate ? (
            <button
              type="button"
              onClick={() => {
                const nextValue = query.trim();
                if (!nextValue) {
                  return;
                }
                setQuery(nextValue);
                onChange(`__new__:${nextValue}`);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 border-t px-3 py-2 text-left text-sm font-medium transition hover:bg-sky-50"
              style={{ color: 'var(--accent)', borderColor: 'var(--card-border)' }}
            >
              <Sparkles size={13} />
              Create "{query.trim()}" as new company
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function DealForm({ onClose, user, prospects, organizations, users }) {
  const { addDeal } = useData();
  const [form, setForm] = useState({
    title: '',
    personId: '',
    companyId: '',
    value: '',
    stage: 'Discovery',
    expectedCloseDate: '',
    ownerId: user?.id || '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const onPersonChange = (event) => {
    const personId = event.target.value;
    const person = prospects.find((prospect) => prospect.id === personId);
    const companyId = person?.organizationIds?.[0] || '';
    setForm((prev) => ({ ...prev, personId, companyId }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await addDeal({ ...form, ownerId: form.ownerId || user?.id });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add deal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormSection title="Deal Details" subtitle="Keep value and ownership clean for accurate forecasting.">
        <Field label="Deal Title *">
          <input
            className="field"
            placeholder="Acme Annual Plan"
            value={form.title}
            onChange={set('title')}
            required
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Customer">
            <select className="field" value={form.personId} onChange={onPersonChange}>
              <option value="">- Select customer -</option>
              {prospects.map((prospect) => (
                <option key={prospect.id} value={prospect.id}>
                  {prospect.firstName} {prospect.lastName}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Company"
            helper="Pick an existing company, or type to create one directly."
          >
            <CompanyCombobox
              organizations={organizations}
              value={form.companyId}
              onChange={(id) => setForm((prev) => ({ ...prev, companyId: id }))}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Deal Value (INR)">
            <input className="field" type="number" placeholder="50000" value={form.value} onChange={set('value')} />
          </Field>
          <Field label="Stage">
            <select className="field" value={form.stage} onChange={set('stage')}>
              {opportunityStages.map((stage) => (
                <option key={stage}>{stage}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Expected Close Date">
          <input className="field" type="date" value={form.expectedCloseDate} onChange={set('expectedCloseDate')} />
        </Field>

        <Field label="Assigned Owner">
          <select className="field" value={form.ownerId} onChange={set('ownerId')}>
            <option value="">Current user</option>
            {users.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.role})
              </option>
            ))}
          </select>
        </Field>
      </FormSection>
      <ErrorText text={error} />
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary min-w-36" disabled={submitting}>
          {submitting ? 'Adding...' : 'Add Deal'}
        </button>
      </div>
    </form>
  );
}

function FollowUpForm({ onClose, user, prospects, users, isPremium }) {
  const { addFollowUp } = useData();
  const [form, setForm] = useState({
    title: '',
    relatedPersonId: '',
    dueDate: '',
    priority: 'Medium',
    notes: '',
    repeat: 'None',
    assignedTo: user?.id || '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await addFollowUp({
        ...form,
        ownerId: user?.id,
        assignedTo: form.assignedTo || user?.id,
        taskType: 'Follow-up',
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add follow-up');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormSection title="Follow-up Task" subtitle="Keep owner, due date, and repetition crystal clear.">
        <Field label="Title *">
          <input
            className="field"
            placeholder="Send pricing proposal"
            value={form.title}
            onChange={set('title')}
            required
          />
        </Field>
        <Field label="Related Customer">
          <select className="field" value={form.relatedPersonId} onChange={set('relatedPersonId')}>
            <option value="">- Select customer -</option>
            {prospects.map((prospect) => (
              <option key={prospect.id} value={prospect.id}>
                {prospect.firstName} {prospect.lastName}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Due Date">
            <input className="field" type="date" value={form.dueDate} onChange={set('dueDate')} />
          </Field>
          <Field label="Priority">
            <select className="field" value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((priority) => (
                <option key={priority}>{priority}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Assign To">
          <AssigneePicker
            users={users}
            value={form.assignedTo}
            onChange={(assignedTo) => setForm((prev) => ({ ...prev, assignedTo }))}
            placeholder="Select team member"
          />
        </Field>
        <Field
          label={<span className="flex items-center gap-2">Repeat {!isPremium && <LockedFeatureBadge />}</span>}
          helper={!isPremium ? 'Upgrade to unlock recurring task automation.' : ''}
        >
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {REPEAT_OPTIONS.map((option) => {
              const locked = !isPremium && option !== 'None';
              const selected = form.repeat === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => !locked && setForm((prev) => ({ ...prev, repeat: option }))}
                  disabled={locked}
                  title={locked ? 'Upgrade to unlock recurring task automation.' : option}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                    selected
                      ? 'border-sky-300 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  } ${locked ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <span>{option}</span>
                  {locked && <Lock size={12} />}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Notes">
          <textarea
            className="field resize-none"
            rows={2}
            placeholder="Any context..."
            value={form.notes}
            onChange={set('notes')}
          />
        </Field>
      </FormSection>
      <ErrorText text={error} />
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary min-w-36" disabled={submitting}>
          {submitting ? 'Adding...' : 'Add Follow-up'}
        </button>
      </div>
    </form>
  );
}

function SupportForm({ onClose, user, prospects }) {
  const { addSupportCase } = useData();
  const [form, setForm] = useState({ title: '', personId: '', priority: 'Medium' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await addSupportCase({ ...form, ownerId: user?.id });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not add support case');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormSection title="Support Case" subtitle="Track customer issue ownership and urgency.">
        <Field label="Case Title *">
          <input className="field" placeholder="Login issue" value={form.title} onChange={set('title')} required />
        </Field>
        <Field label="Related Customer">
          <select className="field" value={form.personId} onChange={set('personId')}>
            <option value="">- Select customer -</option>
            {prospects.map((prospect) => (
              <option key={prospect.id} value={prospect.id}>
                {prospect.firstName} {prospect.lastName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select className="field" value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
        </Field>
      </FormSection>
      <ErrorText text={error} />
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary min-w-36" disabled={submitting}>
          {submitting ? 'Adding...' : 'Add Support Case'}
        </button>
      </div>
    </form>
  );
}

export default function AddEntityModal({ onClose, defaultTab = 'person' }) {
  const { user, organization } = useAuth();
  const { prospects, organizations, users } = useData();
  const [activeTab, setActiveTab] = useState(defaultTab);
  const overlayRef = useRef(null);
  const isPremium = organization?.plan === 'Premium';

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

  const formLabels = {
    person: 'New Customer',
    company: 'New Company',
    deal: 'New Deal',
    followup: 'New Follow-up',
    support: 'New Support Case',
  };

  return (
    <div className="modal-overlay" ref={overlayRef} onClick={handleOverlayClick}>
      <div className="modal-box">
        <div
          className="flex items-start justify-between px-6 pb-4 pt-5"
          style={{
            borderBottom: '1px solid var(--card-border)',
            background:
              'linear-gradient(180deg, color-mix(in oklab, var(--accent) 10%, transparent 90%), transparent)',
          }}
        >
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
              Quick Create
            </p>
            <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
              {formLabels[activeTab]}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl transition hover:opacity-70"
            style={{ background: 'rgba(100,116,139,0.1)' }}
          >
            <X size={16} style={{ color: 'var(--ink)' }} />
          </button>
        </div>

        <div
          className="flex gap-1 overflow-x-auto px-6 py-3"
          style={{ borderBottom: '1px solid var(--card-border)' }}
        >
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              style={{
                background:
                  activeTab === tab.key
                    ? 'linear-gradient(135deg, var(--accent), var(--accent-strong))'
                    : 'transparent',
                color: activeTab === tab.key ? '#fff' : 'var(--ink-muted)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-6">
          {activeTab === 'person' && (
            <PersonForm
              onClose={onClose}
              user={user}
              prospects={prospects}
              organizations={organizations}
              users={users}
            />
          )}
          {activeTab === 'company' && <CompanyForm onClose={onClose} user={user} prospects={prospects} />}
          {activeTab === 'deal' && (
            <DealForm
              onClose={onClose}
              user={user}
              prospects={prospects}
              organizations={organizations}
              users={users}
            />
          )}
          {activeTab === 'followup' && (
            <FollowUpForm
              onClose={onClose}
              user={user}
              prospects={prospects}
              users={users}
              isPremium={isPremium}
            />
          )}
          {activeTab === 'support' && <SupportForm onClose={onClose} user={user} prospects={prospects} />}
        </div>
      </div>
    </div>
  );
}
