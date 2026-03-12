import { ChevronDown, ExternalLink, Eye, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import CompanyDetailsOverlay from '../components/CompanyDetailsOverlay';
import HumorousEmptyState from '../components/HumorousEmptyState';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';

const COUNTRY_DIAL_CODES = [
  { code: '+1', label: 'United States (+1)' },
  { code: '+44', label: 'United Kingdom (+44)' },
  { code: '+91', label: 'India (+91)' },
  { code: '+61', label: 'Australia (+61)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'UAE (+971)' },
];
const EMPLOYEE_SIZE_OPTIONS = ['0-50', '50-100', '100-250', '250-500', '500-1000', '1000+'];

function splitPhoneNumber(value) {
  const raw = String(value || '').trim();
  if (!raw) return { countryCode: '+1', number: '' };
  const match = raw.match(/^(\+\d{1,4})\s*(.*)$/);
  if (!match) return { countryCode: '+1', number: raw };
  return { countryCode: match[1], number: match[2] || '' };
}

function composePhoneNumber(countryCode, phoneLocal) {
  const local = String(phoneLocal || '').trim();
  if (!local) return '';
  const prefix = String(countryCode || '').trim();
  return prefix ? `${prefix} ${local}` : local;
}

function formatIndustryLabel(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((token) => {
      if (!token || token === '&') return token;
      return token[0].toUpperCase() + token.slice(1);
    })
    .join(' ');
}

export default function OrganizationsPage() {
  usePageTitle('Companies');
  const {
    organizations,
    users,
    prospects,
    opportunities,
    tasks,
    activities,
    updateCompany,
    loading,
    error,
  } = useData();
  const [actionError, setActionError] = useState('');
  const [editingCompany, setEditingCompany] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    industry: '',
    website: '',
    workPhoneCountry: '+1',
    workPhoneLocal: '',
    address: '',
    employeeSize: '',
    customerIds: [],
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [search, setSearch] = useState('');

  // New state
  const [industryFilter, setIndustryFilter] = useState('all');
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [filterSysOpen, setFilterSysOpen] = useState(true);
  const [filterOwnerOpen, setFilterOwnerOpen] = useState(true);
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [perPage, setPerPage] = useState(25);
  const [companyDetailsId, setCompanyDetailsId] = useState('');

  const resolveOwner = (ownerId) => users.find((user) => user.id === ownerId)?.name || 'Unassigned';

  const industries = useMemo(
    () => [...new Set(organizations.map((o) => String(o.industry || '').trim()).filter(Boolean))],
    [organizations],
  );

  const prospectNameById = useMemo(
    () =>
      new Map(
        prospects.map((prospect) => [
          prospect.id,
          `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim() ||
            prospect.email ||
            'Unnamed customer',
        ]),
      ),
    [prospects],
  );

  const companyLinksById = useMemo(() => {
    const map = new Map();

    organizations.forEach((organization) => {
      map.set(organization.id, {
        customerIds: new Set(organization.linkedProspects || []),
        dealIds: new Set(organization.linkedOpportunities || []),
      });
    });

    prospects.forEach((prospect) => {
      (prospect.organizationIds || []).forEach((organizationId) => {
        if (!map.has(organizationId)) {
          map.set(organizationId, { customerIds: new Set(), dealIds: new Set() });
        }
        map.get(organizationId).customerIds.add(prospect.id);
      });
    });

    opportunities.forEach((opportunity) => {
      if (!opportunity.organization) {
        return;
      }
      if (!map.has(opportunity.organization)) {
        map.set(opportunity.organization, { customerIds: new Set(), dealIds: new Set() });
      }
      map.get(opportunity.organization).dealIds.add(opportunity.id);
    });

    return map;
  }, [opportunities, organizations, prospects]);

  const selectedCompany = useMemo(
    () => organizations.find((organization) => organization.id === companyDetailsId) || null,
    [companyDetailsId, organizations],
  );

  const filtered = useMemo(() => {
    let result = organizations;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (org) =>
          (org.organizationName || '').toLowerCase().includes(q) ||
          (org.industry || '').toLowerCase().includes(q),
      );
    }

    if (industryFilter === 'has_customers') {
      result = result.filter((org) => {
        const links = companyLinksById.get(org.id);
        return Boolean(links && links.customerIds.size > 0);
      });
    } else if (industryFilter === 'has_deals') {
      result = result.filter((org) => {
        const links = companyLinksById.get(org.id);
        return Boolean(links && links.dealIds.size > 0);
      });
    } else if (industryFilter !== 'all') {
      result = result.filter((org) => org.industry === industryFilter);
    }

    if (ownerFilter !== 'all') {
      result = result.filter((org) => org.assignedOwner === ownerFilter);
    }

    return result;
  }, [companyLinksById, organizations, search, industryFilter, ownerFilter]);

  const openEditCompany = (organization) => {
    const parsedPhone = splitPhoneNumber(organization.workPhone);
    setEditingCompany(organization);
    setEditForm({
      name: organization.organizationName || organization.name || '',
      industry: organization.industry || '',
      website: organization.website || '',
      workPhoneCountry: parsedPhone.countryCode,
      workPhoneLocal: parsedPhone.number,
      address: organization.address || '',
      employeeSize: organization.employeeSize || '',
      customerIds: organization.linkedProspects || [],
    });
    setActionError('');
  };

  const submitCompanyEdit = async (event) => {
    event.preventDefault();
    if (!editingCompany || !editForm.name.trim()) {
      return;
    }

    setActionError('');
    setSavingEdit(true);
    try {
      await updateCompany(editingCompany.id, {
        name: editForm.name.trim(),
        industry: editForm.industry.trim(),
        website: editForm.website.trim(),
        workPhone: composePhoneNumber(editForm.workPhoneCountry, editForm.workPhoneLocal),
        address: editForm.address.trim(),
        employeeSize: editForm.employeeSize,
        customerIds: editForm.customerIds,
      });
      setEditingCompany(null);
    } catch (editError) {
      setActionError(editError instanceof Error ? editError.message : 'Could not update company');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleRow = (id) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllRows = (e) => {
    if (e.target.checked) {
      setSelectedRows(new Set(filtered.map((o) => o.id)));
    } else {
      setSelectedRows(new Set());
    }
  };

  const allChecked = filtered.length > 0 && filtered.every((o) => selectedRows.has(o.id));

  const isSysFilterActive = industryFilter === 'all' && ownerFilter === 'all';

  const toggleEditCustomer = (customerId) => {
    setEditForm((prev) => {
      const selected = new Set(prev.customerIds || []);
      if (selected.has(customerId)) {
        selected.delete(customerId);
      } else {
        selected.add(customerId);
      }
      return { ...prev, customerIds: Array.from(selected) };
    });
  };

  return (
    <>
      {(actionError || error) && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 mb-3">
          {actionError || error}
        </p>
      )}

      <div className="crm-list-layout crm-list-layout-companies">
        {/* Filter Panel */}
        <div className="crm-filter-panel crm-filter-panel-companies">
          <div className="crm-filter-header">Filter Companies by</div>

          {/* System Defined Filters */}
          <div className="crm-filter-section crm-filter-section-plain">
            <button
              type="button"
              className="crm-filter-section-header crm-filter-section-header-plain"
              onClick={() => setFilterSysOpen((v) => !v)}
            >
              System Defined Filters
              <ChevronDown
                size={14}
                style={{
                  transform: filterSysOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s',
                  flexShrink: 0,
                }}
              />
            </button>
            {filterSysOpen && (
              <div className="crm-filter-section-body crm-filter-section-body-plain">
                <button
                  type="button"
                  className={`crm-filter-item${isSysFilterActive ? ' crm-filter-item-active' : ''}`}
                  onClick={() => {
                    setIndustryFilter('all');
                    setOwnerFilter('all');
                  }}
                >
                  <span className="crm-filter-item-dot" />
                  All Companies
                </button>
                <button
                  type="button"
                  className={`crm-filter-item${industryFilter === 'has_customers' ? ' crm-filter-item-active' : ''}`}
                  onClick={() => {
                    setIndustryFilter('has_customers');
                    setOwnerFilter('all');
                  }}
                >
                  <span className="crm-filter-item-dot" />
                  Has Customers
                </button>
                <button
                  type="button"
                  className={`crm-filter-item${industryFilter === 'has_deals' ? ' crm-filter-item-active' : ''}`}
                  onClick={() => {
                    setIndustryFilter('has_deals');
                    setOwnerFilter('all');
                  }}
                >
                  <span className="crm-filter-item-dot" />
                  Has Deals
                </button>
              </div>
            )}
          </div>

          {/* Filter By Fields - Industry */}
          {industries.length > 0 && (
            <div className="crm-filter-section crm-filter-section-plain">
              <div className="crm-filter-section-header crm-filter-section-header-plain" style={{ cursor: 'default', fontWeight: 600 }}>
                Industry
              </div>
              <div className="crm-filter-section-body crm-filter-section-body-plain">
                {industries.map((ind) => (
                  <button
                    key={ind}
                    type="button"
                    className={`crm-filter-item${industryFilter === ind ? ' crm-filter-item-active' : ''}`}
                    onClick={() => {
                      setIndustryFilter(ind);
                      setOwnerFilter('all');
                    }}
                  >
                    <span className="crm-filter-item-dot" />
                    {formatIndustryLabel(ind)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Filter By Fields - Owner */}
          {users.length > 0 && (
            <div className="crm-filter-section crm-filter-section-plain">
              <button
                type="button"
                className="crm-filter-section-header crm-filter-section-header-plain"
                onClick={() => setFilterOwnerOpen((v) => !v)}
              >
                Owner
                <ChevronDown
                  size={14}
                  style={{
                    transform: filterOwnerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.2s',
                    flexShrink: 0,
                  }}
                />
              </button>
              {filterOwnerOpen && (
                <div className="crm-filter-section-body crm-filter-section-body-plain">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      className={`crm-filter-item${ownerFilter === u.id ? ' crm-filter-item-active' : ''}`}
                      onClick={() => {
                        setOwnerFilter(u.id);
                        setIndustryFilter('all');
                      }}
                    >
                      <span className="crm-filter-item-dot" />
                      {u.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Main Content */}
        <div className="crm-list-content crm-list-content-companies">
          {/* Toolbar */}
          <div className="crm-list-toolbar crm-companies-toolbar">
            <div className="crm-list-toolbar-left">
              <span className="crm-records-count">
                <strong>{loading ? '—' : filtered.length}</strong>{' '}
                {filtered.length === 1 ? 'Company' : 'Companies'}
              </span>
            </div>
            <div className="crm-list-toolbar-right crm-companies-toolbar-right">
              <div className="crm-companies-toolbar-primary">
                <input
                  className="crm-search-field"
                  placeholder="Search companies..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="crm-btn-create"
                  onClick={() => alert('Use the + menu at the top to create a new company.')}
                >
                  + Create Company
                </button>
              </div>

              <div className="crm-companies-toolbar-secondary">
                <button type="button" className="crm-btn-actions">
                  Actions <ChevronDown size={13} />
                </button>
                <select
                  className="crm-per-page-select"
                  value={perPage}
                  onChange={(e) => setPerPage(Number(e.target.value))}
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th className="crm-col-check">
                    <input
                      type="checkbox"
                      className="crm-table-checkbox"
                      checked={allChecked}
                      onChange={toggleAllRows}
                    />
                  </th>
                  <th>
                    <button type="button" className="crm-th-sort">
                      Company Name
                    </button>
                  </th>
                  <th>
                    <button type="button" className="crm-th-sort">
                      Industry
                    </button>
                  </th>
                  <th>
                    <button type="button" className="crm-th-sort">
                      Owner
                    </button>
                  </th>
                  <th>
                    <button type="button" className="crm-th-sort">
                      Customers
                    </button>
                  </th>
                  <th>
                    <button type="button" className="crm-th-sort">
                      Deals
                    </button>
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={`skel-${i}`}>
                      <td className="crm-col-check">
                        <div className="crm-skeleton" style={{ width: 16, height: 16, borderRadius: 3 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 160, height: 14 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 110, height: 13 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 90, height: 13 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 30, height: 13 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 30, height: 13 }} />
                      </td>
                      <td>
                        <div className="crm-skeleton" style={{ width: 56, height: 26 }} />
                      </td>
                    </tr>
                  ))
                ) : !filtered.length ? (
                  <tr>
                    <td colSpan={7} className="crm-table-empty">
                      <HumorousEmptyState
                        title={search ? 'No companies match your search' : 'No companies yet'}
                        subtitle={
                          search
                            ? 'The company directory is hiding from that search term.'
                            : 'You have not added any companies yet. Your CRM networking event has not started.'
                        }
                        note={
                          search
                            ? 'Try fewer words or clear search to view all companies.'
                            : 'Add one using the Create Company button or top + menu.'
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filtered.slice(0, perPage).map((org) => {
                    const links = companyLinksById.get(org.id);
                    const customerIds = links ? Array.from(links.customerIds) : [];
                    const customerNames = customerIds
                      .map((id) => prospectNameById.get(id))
                      .filter(Boolean);
                    const dealCount = links?.dealIds.size || 0;

                    return (
                      <tr key={org.id}>
                        <td className="crm-col-check">
                          <input
                            type="checkbox"
                            className="crm-table-checkbox"
                            checked={selectedRows.has(org.id)}
                            onChange={() => toggleRow(org.id)}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="crm-table-name-link"
                            style={{ border: 'none', background: 'none', padding: 0 }}
                            onClick={() => setCompanyDetailsId(org.id)}
                          >
                            {org.organizationName}
                          </button>
                        </td>
                        <td>
                          {org.industry ? (
                            <span className="crm-badge crm-badge-blue crm-company-industry-badge">{formatIndustryLabel(org.industry)}</span>
                          ) : (
                            <span style={{ opacity: 0.4, fontStyle: 'italic' }}>—</span>
                          )}
                        </td>
                        <td>{resolveOwner(org.assignedOwner)}</td>
                        <td>
                          {customerNames.length ? (
                            <span
                              className="crm-badge crm-badge-green"
                              title={customerNames.join(', ')}
                            >
                              {customerNames.length}
                            </span>
                          ) : (
                            <span style={{ opacity: 0.4 }}>—</span>
                          )}
                        </td>
                        <td>
                          {dealCount ? (
                            <span className="crm-badge crm-badge-blue">{dealCount}</span>
                          ) : (
                            <span style={{ opacity: 0.4 }}>—</span>
                          )}
                        </td>
                        <td>
                          <div className="crm-table-actions crm-table-actions-companies">
                            <button
                              type="button"
                              className="crm-table-action-btn crm-table-action-btn-view"
                              onClick={() => setCompanyDetailsId(org.id)}
                              title="View company"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              className="crm-table-action-btn crm-table-action-btn-edit"
                              onClick={() => openEditCompany(org)}
                              title="Edit company"
                            >
                              <Pencil size={13} />
                            </button>
                            {org.website ? (
                              <a
                                href={org.website}
                                target="_blank"
                                rel="noreferrer"
                                title="Open website"
                                className="crm-table-action-btn crm-table-action-btn-link"
                              >
                                <ExternalLink size={13} />
                              </a>
                            ) : (
                              <span
                                className="crm-table-action-btn crm-table-action-btn-link is-disabled"
                                style={{ cursor: 'default' }}
                              >
                                <ExternalLink size={13} />
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selectedCompany ? (
        <CompanyDetailsOverlay
          company={selectedCompany}
          users={users}
          prospects={prospects}
          opportunities={opportunities}
          tasks={tasks}
          activities={activities}
          onClose={() => setCompanyDetailsId('')}
          onEdit={() => {
            setCompanyDetailsId('');
            openEditCompany(selectedCompany);
          }}
        />
      ) : null}

      {/* Edit Company Modal */}
      {editingCompany && (
        <div className="modal-overlay" onClick={() => !savingEdit && setEditingCompany(null)}>
          <div className="modal-box" onClick={(event) => event.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 pb-4 pt-6"
              style={{ borderBottom: '1px solid var(--card-border)' }}
            >
              <h3 className="text-base font-bold" style={{ color: 'var(--ink)' }}>
                Edit Company
              </h3>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => setEditingCompany(null)}
                disabled={savingEdit}
              >
                Close
              </button>
            </div>
            <form onSubmit={submitCompanyEdit} className="space-y-4 p-6">
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Company Name
                </div>
                <input
                  className="field"
                  value={editForm.name}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, name: event.target.value }))}
                  required
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Industry
                </div>
                <input
                  className="field"
                  value={editForm.industry}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, industry: event.target.value }))
                  }
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Website
                </div>
                <input
                  className="field"
                  value={editForm.website}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, website: event.target.value }))
                  }
                />
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Work Phone
                </div>
                <div className="grid grid-cols-[minmax(0,0.48fr),minmax(0,1fr)] gap-2">
                  <select
                    className="field"
                    value={editForm.workPhoneCountry}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, workPhoneCountry: event.target.value }))
                    }
                  >
                    {COUNTRY_DIAL_CODES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.label}
                      </option>
                    ))}
                  </select>
                  <input
                    className="field"
                    value={editForm.workPhoneLocal}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, workPhoneLocal: event.target.value }))
                    }
                    placeholder="Work phone number"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div
                    className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Employee Size
                  </div>
                  <select
                    className="field"
                    value={editForm.employeeSize}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, employeeSize: event.target.value }))
                    }
                  >
                    <option value="">Select size</option>
                    {EMPLOYEE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div
                    className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Address
                  </div>
                  <input
                    className="field"
                    value={editForm.address}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, address: event.target.value }))
                    }
                    placeholder="Street, city, state, country"
                  />
                </div>
              </div>
              <div>
                <div
                  className="mb-1.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Linked Customers
                </div>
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
                            checked={editForm.customerIds.includes(prospect.id)}
                            onChange={() => toggleEditCustomer(prospect.id)}
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingCompany(null)}
                  disabled={savingEdit}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
