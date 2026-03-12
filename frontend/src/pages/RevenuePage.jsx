import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  FUNNEL_STAGE_ORDER,
  LEAD_SOURCE_ORDER,
  buildDateRange,
  buildDealsByCustomer,
  classifyProspectFunnelStage,
  getDealCloseDate,
  getProspectDisplayName,
  isWithinRange,
  normalizeLeadSource,
  toDate,
} from '../utils/analytics';
import { formatCurrencyINR } from '../utils/formatters';

const STAGE_ORDER = ['Discovery', 'Discussion', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost'];

const RANGE_PRESETS = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_3_months', label: 'Last 3 months' },
  { value: 'custom', label: 'Custom range' },
];

function percentage(part, total) {
  if (!total) {
    return 0;
  }
  return Math.round((part / total) * 100);
}

function daysBetween(startValue, endValue) {
  const start = toDate(startValue);
  const end = toDate(endValue);
  if (!start || !end) {
    return null;
  }
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) {
    return null;
  }
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function monthKey(dateValue) {
  const date = new Date(dateValue);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(monthKeyValue) {
  const [year, month] = monthKeyValue.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function rangeLabel(rangePreset, range) {
  if (rangePreset === 'this_week') return 'This week';
  if (rangePreset === 'this_month') return 'This month';
  if (rangePreset === 'last_3_months') return 'Last 3 months';
  return `${range.start.toLocaleDateString('en-IN')} - ${range.end.toLocaleDateString('en-IN')}`;
}

export default function RevenuePage() {
  usePageTitle('Reports');

  const { user } = useAuth();
  const { opportunities, prospects, users, activities, loading, error } = useData();

  const isAdmin = user?.role === 'Admin';

  const [rangePreset, setRangePreset] = useState('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [drilldown, setDrilldown] = useState(null);
  const [salespersonOverlay, setSalespersonOverlay] = useState(null);

  useEffect(() => {
    if (!salespersonOverlay) {
      return undefined;
    }
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        setSalespersonOverlay(null);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [salespersonOverlay]);

  const range = useMemo(
    () => buildDateRange({ preset: rangePreset, customStart, customEnd }),
    [rangePreset, customStart, customEnd],
  );

  const usersById = useMemo(
    () => new Map(users.map((member) => [member.id, member.name || 'Unassigned'])),
    [users],
  );

  const prospectsById = useMemo(
    () => new Map(prospects.map((prospect) => [prospect.id, prospect])),
    [prospects],
  );

  const dealsByCustomer = useMemo(
    () => buildDealsByCustomer(opportunities),
    [opportunities],
  );

  const filteredProspects = useMemo(
    () => prospects.filter((prospect) => isWithinRange(prospect.createdAt || prospect.updatedAt, range)),
    [prospects, range],
  );

  const filteredDeals = useMemo(
    () => opportunities.filter((deal) => isWithinRange(deal.createdAt || deal.updatedAt, range)),
    [opportunities, range],
  );

  const filteredActivities = useMemo(
    () => activities.filter((activity) => isWithinRange(activity.timestamp, range)),
    [activities, range],
  );

  const toLeadDrillRows = (records) =>
    records.map((lead) => ({
      id: lead.id,
      primary: lead.name,
      secondary: `${lead.stage} • ${lead.source}`,
      metric: lead.ownerName,
      link: `/prospects/${lead.id}`,
    }));

  const toDealDrillRows = (records) =>
    records.map((deal) => ({
      id: deal.id,
      primary: deal.opportunityName || 'Untitled Deal',
      secondary: `${getProspectDisplayName(prospectsById.get(deal.customerId))} • ${deal.stage}`,
      metric: `${formatCurrencyINR(deal.value)} • ${usersById.get(deal.assignedOwner) || 'Unassigned'}`,
      link: '/opportunities',
    }));

  const funnelStageRows = useMemo(() => {
    const grouped = Object.fromEntries(FUNNEL_STAGE_ORDER.map((stage) => [stage, []]));

    filteredProspects.forEach((prospect) => {
      const stage = classifyProspectFunnelStage(prospect, dealsByCustomer.get(prospect.id) || []);
      if (!stage || !grouped[stage]) {
        return;
      }
      grouped[stage].push({
        id: prospect.id,
        name: getProspectDisplayName(prospect),
        stage,
        source: normalizeLeadSource(prospect.source),
        ownerName: usersById.get(prospect.ownerId) || 'Unassigned',
      });
    });

    return FUNNEL_STAGE_ORDER.map((stage, index) => {
      const records = grouped[stage] || [];
      const previousStageCount = index === 0 ? records.length : (grouped[FUNNEL_STAGE_ORDER[index - 1]] || []).length;
      const conversionFromPrevious = index === 0 ? 100 : percentage(records.length, previousStageCount);
      return {
        stage,
        records,
        count: records.length,
        conversionFromPrevious,
      };
    });
  }, [filteredProspects, dealsByCustomer, usersById]);

  const sourcePerformanceRows = useMemo(() => {
    return LEAD_SOURCE_ORDER.map((source) => {
      const leads = filteredProspects.filter((prospect) => normalizeLeadSource(prospect.source) === source);
      const converted = leads.filter((prospect) => {
        const stage = classifyProspectFunnelStage(prospect, dealsByCustomer.get(prospect.id) || []);
        return stage === 'Won';
      });
      return {
        source,
        leads,
        converted,
        leadCount: leads.length,
        convertedCount: converted.length,
        conversionRate: percentage(converted.length, leads.length),
      };
    });
  }, [filteredProspects, dealsByCustomer]);

  const topCustomerRows = useMemo(() => {
    const rows = filteredProspects
      .map((prospect) => {
        const deals = filteredDeals.filter((deal) => deal.customerId === prospect.id);
        const wonRevenue = deals
          .filter((deal) => deal.stage === 'Closed Won')
          .reduce((sum, deal) => sum + Number(deal.value || 0), 0);

        return {
          id: prospect.id,
          name: getProspectDisplayName(prospect),
          deals,
          dealCount: deals.length,
          wonRevenue,
        };
      })
      .filter((row) => row.dealCount > 0)
      .sort((first, second) => {
        if (second.wonRevenue !== first.wonRevenue) {
          return second.wonRevenue - first.wonRevenue;
        }
        return second.dealCount - first.dealCount;
      });

    return rows;
  }, [filteredProspects, filteredDeals]);

  const salespersonRows = useMemo(() => {
    const byOwner = new Map();

    filteredDeals.forEach((deal) => {
      const ownerId = deal.assignedOwner || 'unknown';
      const current = byOwner.get(ownerId) || [];
      current.push(deal);
      byOwner.set(ownerId, current);
    });

    return Array.from(byOwner.entries())
      .map(([ownerId, ownerDeals]) => {
        const wonDeals = ownerDeals.filter((deal) => deal.stage === 'Closed Won');
        const revenue = wonDeals.reduce((sum, deal) => sum + Number(deal.value || 0), 0);

        const emailCount = filteredActivities.filter(
          (activity) =>
            activity.userId === ownerId &&
            (String(activity.metadata?.interaction_kind || '') === 'email' || String(activity.message || '').toLowerCase().includes('email')),
        ).length;

        const callCount = filteredActivities.filter(
          (activity) => activity.userId === ownerId && String(activity.metadata?.interaction_kind || '') === 'call',
        ).length;

        const meetingCount = filteredActivities.filter(
          (activity) => activity.userId === ownerId && String(activity.metadata?.interaction_kind || '') === 'meeting',
        ).length;

        return {
          ownerId,
          ownerName: usersById.get(ownerId) || 'Unassigned',
          deals: ownerDeals,
          totalDeals: ownerDeals.length,
          dealsWon: wonDeals.length,
          revenue,
          conversionRate: percentage(wonDeals.length, ownerDeals.length),
          averageDealSize: wonDeals.length ? revenue / wonDeals.length : 0,
          callCount,
          meetingCount,
          emailCount,
        };
      })
      .sort((first, second) => {
        if (second.revenue !== first.revenue) {
          return second.revenue - first.revenue;
        }
        return second.dealsWon - first.dealsWon;
      });
  }, [filteredDeals, filteredActivities, usersById]);

  const wonDealsInRange = useMemo(() => {
    return opportunities.filter(
      (deal) =>
        deal.stage === 'Closed Won' &&
        isWithinRange(getDealCloseDate(deal), range),
    );
  }, [opportunities, range]);

  const monthlyRevenueRows = useMemo(() => {
    const buckets = [];
    const start = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    const end = new Date(range.end.getFullYear(), range.end.getMonth(), 1);
    const cursor = new Date(start);

    while (cursor <= end && buckets.length < 12) {
      const key = monthKey(cursor);
      buckets.push({ key, label: monthLabel(key), amount: 0, deals: [] });
      cursor.setMonth(cursor.getMonth() + 1);
    }

    const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));

    wonDealsInRange.forEach((deal) => {
      const key = monthKey(getDealCloseDate(deal));
      const bucket = byKey.get(key);
      if (!bucket) {
        return;
      }
      bucket.amount += Number(deal.value || 0);
      bucket.deals.push(deal);
    });

    return buckets;
  }, [range, wonDealsInRange]);

  const stageValueRows = useMemo(() => {
    return STAGE_ORDER.map((stage) => {
      const deals = filteredDeals.filter((deal) => deal.stage === stage);
      const value = deals.reduce((sum, deal) => sum + Number(deal.value || 0), 0);
      return { stage, deals, value };
    });
  }, [filteredDeals]);

  const lostReasonRows = useMemo(() => {
    const lostDeals = opportunities.filter(
      (deal) => deal.stage === 'Closed Lost' && isWithinRange(getDealCloseDate(deal), range),
    );

    const grouped = new Map();
    lostDeals.forEach((deal) => {
      const reason = (deal.lostReason || 'Unspecified').trim() || 'Unspecified';
      const current = grouped.get(reason) || [];
      current.push(deal);
      grouped.set(reason, current);
    });

    return Array.from(grouped.entries())
      .map(([reason, deals]) => ({
        reason,
        deals,
        count: deals.length,
        value: deals.reduce((sum, deal) => sum + Number(deal.value || 0), 0),
      }))
      .sort((first, second) => second.count - first.count);
  }, [opportunities, range]);

  const pipelineVelocity = useMemo(() => {
    const rows = wonDealsInRange
      .map((deal) => ({
        deal,
        daysToClose: daysBetween(deal.createdAt, getDealCloseDate(deal)),
      }))
      .filter((row) => row.daysToClose !== null)
      .sort((first, second) => first.daysToClose - second.daysToClose);

    const averageDays = rows.length
      ? Math.round(rows.reduce((sum, row) => sum + row.daysToClose, 0) / rows.length)
      : 0;

    const medianDays = rows.length
      ? rows[Math.floor(rows.length / 2)].daysToClose
      : 0;

    return {
      averageDays,
      medianDays,
      rows,
      dealCount: rows.length,
    };
  }, [wonDealsInRange]);

  const maxMonthlyRevenue = useMemo(
    () => Math.max(1, ...monthlyRevenueRows.map((row) => row.amount || 0)),
    [monthlyRevenueRows],
  );

  const maxStageValue = useMemo(
    () => Math.max(1, ...stageValueRows.map((row) => row.value || 0)),
    [stageValueRows],
  );

  const maxLostReasonCount = useMemo(
    () => Math.max(1, ...lostReasonRows.map((row) => row.count || 0)),
    [lostReasonRows],
  );

  const wonRevenueTotal = wonDealsInRange.reduce((sum, deal) => sum + Number(deal.value || 0), 0);

  return (
    <div className="crm-home">
      {error && (
        <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <section className="crm-panel rpt-filter-panel">
        <header className="crm-panel-header">
          <span>Reports & Analytics</span>
          <span className="dash-widget-note">{rangeLabel(rangePreset, range)}</span>
        </header>
        <div className="crm-panel-body rpt-filter-body">
          <div className="rpt-filter-row">
            <label className="rpt-filter-field">
              <span>Range</span>
              <select className="field" value={rangePreset} onChange={(event) => setRangePreset(event.target.value)}>
                {RANGE_PRESETS.map((preset) => (
                  <option key={preset.value} value={preset.value}>{preset.label}</option>
                ))}
              </select>
            </label>

            {rangePreset === 'custom' && (
              <>
                <label className="rpt-filter-field">
                  <span>From</span>
                  <input
                    className="field"
                    type="date"
                    value={customStart}
                    onChange={(event) => setCustomStart(event.target.value)}
                  />
                </label>
                <label className="rpt-filter-field">
                  <span>To</span>
                  <input
                    className="field"
                    type="date"
                    value={customEnd}
                    onChange={(event) => setCustomEnd(event.target.value)}
                  />
                </label>
              </>
            )}
          </div>

          <div className="crm-stat-grid">
            <div className="crm-stat-card">
              <div className="crm-stat-label">Revenue Closed Won</div>
              <div className="crm-stat-value">{formatCurrencyINR(wonRevenueTotal)}</div>
              <div className="crm-stat-sub">{wonDealsInRange.length} won deals</div>
            </div>
            <div className="crm-stat-card">
              <div className="crm-stat-label">Pipeline Velocity</div>
              <div className="crm-stat-value">{pipelineVelocity.averageDays}d</div>
              <div className="crm-stat-sub">Average days to close</div>
            </div>
            <div className="crm-stat-card">
              <div className="crm-stat-label">Leads Added</div>
              <div className="crm-stat-value">{filteredProspects.length}</div>
              <div className="crm-stat-sub">In selected range</div>
            </div>
            <div className="crm-stat-card">
              <div className="crm-stat-label">Deals Created</div>
              <div className="crm-stat-value">{filteredDeals.length}</div>
              <div className="crm-stat-sub">In selected range</div>
            </div>
          </div>
        </div>
      </section>

      <div className="rpt-grid rpt-grid-two">
        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Sales Funnel Report</span>
            <span className="dash-widget-note">Stage conversion rates</span>
          </header>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th style={{ textAlign: 'right' }}>Leads</th>
                  <th style={{ textAlign: 'right' }}>Conversion</th>
                </tr>
              </thead>
              <tbody>
                {funnelStageRows.map((row) => (
                  <tr key={row.stage}>
                    <td>
                      <button
                        type="button"
                        className="rpt-link-btn"
                        onClick={() => setDrilldown({ title: `${row.stage} Leads`, rows: toLeadDrillRows(row.records) })}
                      >
                        {row.stage}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{row.count}</td>
                    <td style={{ textAlign: 'right' }}>{row.conversionFromPrevious}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Lead Source Performance</span>
            <span className="dash-widget-note">Leads, conversions, conversion rate</span>
          </header>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th style={{ textAlign: 'right' }}>Leads</th>
                  <th style={{ textAlign: 'right' }}>Conversions</th>
                  <th style={{ textAlign: 'right' }}>Rate</th>
                </tr>
              </thead>
              <tbody>
                {sourcePerformanceRows.map((row) => (
                  <tr key={row.source}>
                    <td>
                      <button
                        type="button"
                        className="rpt-link-btn"
                        onClick={() => setDrilldown({ title: `${row.source} Leads`, rows: toLeadDrillRows(row.leads.map((lead) => ({
                          id: lead.id,
                          name: getProspectDisplayName(lead),
                          source: row.source,
                          stage: classifyProspectFunnelStage(lead, dealsByCustomer.get(lead.id) || []) || 'Lost',
                          ownerName: usersById.get(lead.ownerId) || 'Unassigned',
                        }))) })}
                      >
                        {row.source}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right' }}>{row.leadCount}</td>
                    <td style={{ textAlign: 'right' }}>{row.convertedCount}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{row.conversionRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="rpt-grid rpt-grid-two">
        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Top Customers</span>
            <span className="dash-widget-note">By revenue and deal count</span>
          </header>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th style={{ textAlign: 'right' }}>Revenue</th>
                  <th style={{ textAlign: 'right' }}>Deals</th>
                </tr>
              </thead>
              <tbody>
                {!topCustomerRows.length ? (
                  <tr>
                    <td colSpan={3} className="crm-table-empty">No customer deal data for this range.</td>
                  </tr>
                ) : (
                  topCustomerRows.slice(0, 10).map((row) => (
                    <tr key={row.id}>
                      <td>
                        <button
                          type="button"
                          className="rpt-link-btn"
                          onClick={() => setDrilldown({
                            title: `${row.name} Deals`,
                            rows: toDealDrillRows(row.deals),
                          })}
                        >
                          {row.name}
                        </button>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrencyINR(row.wonRevenue)}</td>
                      <td style={{ textAlign: 'right' }}>{row.dealCount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Salesperson Performance</span>
            <span className="dash-widget-note">Admin only</span>
          </header>
          <div className="crm-panel-body">
            {!isAdmin ? (
              <div className="dash-empty-state">Admin access required for salesperson performance.</div>
            ) : (
              <div className="crm-table-wrap">
                <table className="crm-table">
                  <thead>
                    <tr>
                      <th>Salesperson</th>
                      <th style={{ textAlign: 'right' }}>Won</th>
                      <th style={{ textAlign: 'right' }}>Revenue</th>
                      <th style={{ textAlign: 'right' }}>Conversion</th>
                      <th style={{ textAlign: 'right' }}>Avg Deal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!salespersonRows.length ? (
                      <tr>
                        <td colSpan={5} className="crm-table-empty">No salesperson deal activity in this range.</td>
                      </tr>
                    ) : (
                      salespersonRows.map((row) => (
                        <tr key={row.ownerId}>
                          <td>
                            <button
                              type="button"
                              className="rpt-link-btn"
                              onClick={() => setSalespersonOverlay(row)}
                            >
                              {row.ownerName}
                            </button>
                            <p className="rpt-subtext">
                              Calls {row.callCount} - Meetings {row.meetingCount} - Emails {row.emailCount}
                            </p>
                          </td>
                          <td style={{ textAlign: 'right' }}>{row.dealsWon}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrencyINR(row.revenue)}</td>
                          <td style={{ textAlign: 'right' }}>{row.conversionRate}%</td>
                          <td style={{ textAlign: 'right' }}>{formatCurrencyINR(row.averageDealSize)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="rpt-grid rpt-grid-two">
        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Monthly Revenue Trend</span>
            <span className="dash-widget-note">Closed won revenue</span>
          </header>
          <div className="crm-panel-body">
            <div className="rpt-bar-chart">
              {monthlyRevenueRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  className="rpt-bar-item"
                  onClick={() => setDrilldown({ title: `${row.label} Won Deals`, rows: toDealDrillRows(row.deals) })}
                >
                  <span className="rpt-bar" style={{ height: `${Math.max(12, Math.round((row.amount / maxMonthlyRevenue) * 140))}px` }} />
                  <span className="rpt-bar-label">{row.label}</span>
                  <span className="rpt-bar-value">{formatCurrencyINR(row.amount)}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Deal Value By Stage</span>
            <span className="dash-widget-note">Created in selected range</span>
          </header>
          <div className="crm-panel-body">
            <div className="rpt-progress-list">
              {stageValueRows.map((row) => (
                <button
                  key={row.stage}
                  type="button"
                  className="rpt-progress-item"
                  onClick={() => setDrilldown({ title: `${row.stage} Deals`, rows: toDealDrillRows(row.deals) })}
                >
                  <div className="rpt-progress-top">
                    <span>{row.stage}</span>
                    <span>{formatCurrencyINR(row.value)}</span>
                  </div>
                  <div className="rpt-progress-track">
                    <span className="rpt-progress-fill" style={{ width: `${Math.round((row.value / maxStageValue) * 100)}%` }} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="rpt-grid rpt-grid-two">
        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Lost Deal Reasons</span>
            <span className="dash-widget-note">Closed lost analysis</span>
          </header>
          <div className="crm-panel-body">
            {!lostReasonRows.length ? (
              <div className="dash-empty-state">No closed lost deals in this range.</div>
            ) : (
              <div className="rpt-progress-list">
                {lostReasonRows.map((row) => (
                  <button
                    key={row.reason}
                    type="button"
                    className="rpt-progress-item"
                    onClick={() => setDrilldown({ title: `${row.reason} Lost Deals`, rows: toDealDrillRows(row.deals) })}
                  >
                    <div className="rpt-progress-top">
                      <span>{row.reason}</span>
                      <span>{row.count} deals</span>
                    </div>
                    <div className="rpt-progress-track">
                      <span
                        className="rpt-progress-fill rpt-progress-fill-danger"
                        style={{ width: `${Math.round((row.count / maxLostReasonCount) * 100)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>Pipeline Velocity</span>
            <span className="dash-widget-note">Average days to close</span>
          </header>
          <div className="crm-panel-body rpt-velocity-panel">
            <div className="rpt-velocity-stat">
              <strong>{pipelineVelocity.averageDays}d</strong>
              <span>Average close time</span>
            </div>
            <div className="rpt-velocity-stat">
              <strong>{pipelineVelocity.medianDays}d</strong>
              <span>Median close time</span>
            </div>
            <div className="rpt-velocity-stat">
              <strong>{pipelineVelocity.dealCount}</strong>
              <span>Won deals in range</span>
            </div>
            <button
              type="button"
              className="crm-btn-secondary"
              onClick={() =>
                setDrilldown({
                  title: 'Pipeline Velocity Deals',
                  rows: pipelineVelocity.rows.map((row) => ({
                    id: row.deal.id,
                    primary: row.deal.opportunityName || 'Untitled Deal',
                    secondary: getProspectDisplayName(prospectsById.get(row.deal.customerId)),
                    metric: `${row.daysToClose}d to close`,
                    link: '/opportunities',
                  })),
                })
              }
            >
              View close-time drill-down
            </button>
          </div>
        </section>
      </div>

      {salespersonOverlay && (
        <div className="modal-overlay" onClick={() => setSalespersonOverlay(null)}>
          <div className="modal-box rpt-salesperson-modal" onClick={(event) => event.stopPropagation()}>
            <header className="rpt-salesperson-modal-header">
              <div>
                <p className="rpt-salesperson-modal-kicker">Salesperson Report</p>
                <h3 className="rpt-salesperson-modal-title">{salespersonOverlay.ownerName}</h3>
                <p className="rpt-subtext">{rangeLabel(rangePreset, range)}</p>
              </div>
              <button type="button" className="crm-btn-secondary" onClick={() => setSalespersonOverlay(null)}>
                Close
              </button>
            </header>

            <div className="rpt-salesperson-modal-body">
              <div className="rpt-salesperson-metrics">
                <article className="rpt-salesperson-metric">
                  <span>Deals Won</span>
                  <strong>{salespersonOverlay.dealsWon}</strong>
                </article>
                <article className="rpt-salesperson-metric">
                  <span>Total Deals</span>
                  <strong>{salespersonOverlay.totalDeals}</strong>
                </article>
                <article className="rpt-salesperson-metric">
                  <span>Revenue</span>
                  <strong>{formatCurrencyINR(salespersonOverlay.revenue)}</strong>
                </article>
                <article className="rpt-salesperson-metric">
                  <span>Conversion</span>
                  <strong>{salespersonOverlay.conversionRate}%</strong>
                </article>
                <article className="rpt-salesperson-metric">
                  <span>Avg Deal</span>
                  <strong>{formatCurrencyINR(salespersonOverlay.averageDealSize)}</strong>
                </article>
              </div>

              <div className="rpt-salesperson-activity">
                <span className="rpt-salesperson-activity-chip">Calls: {salespersonOverlay.callCount}</span>
                <span className="rpt-salesperson-activity-chip">Meetings: {salespersonOverlay.meetingCount}</span>
                <span className="rpt-salesperson-activity-chip">Emails: {salespersonOverlay.emailCount}</span>
              </div>

              <div className="crm-table-wrap">
                <table className="crm-table">
                  <thead>
                    <tr>
                      <th>Deal</th>
                      <th>Context</th>
                      <th>Metric</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!salespersonOverlay.deals.length ? (
                      <tr>
                        <td colSpan={3} className="crm-table-empty">No deals for this salesperson in range.</td>
                      </tr>
                    ) : (
                      toDealDrillRows(salespersonOverlay.deals).map((row) => (
                        <tr key={`${row.id}-${row.primary}`}>
                          <td>
                            <Link to={row.link} className="crm-table-name-link">
                              {row.primary}
                            </Link>
                          </td>
                          <td>{row.secondary}</td>
                          <td>{row.metric}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {drilldown && (
        <section className="crm-panel">
          <header className="crm-panel-header">
            <span>{drilldown.title}</span>
            <button type="button" className="crm-btn-secondary" onClick={() => setDrilldown(null)}>
              Close
            </button>
          </header>
          <div className="crm-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Record</th>
                  <th>Context</th>
                  <th>Metric</th>
                </tr>
              </thead>
              <tbody>
                {!drilldown.rows.length ? (
                  <tr>
                    <td colSpan={3} className="crm-table-empty">No records available.</td>
                  </tr>
                ) : (
                  drilldown.rows.map((row) => (
                    <tr key={`${row.id}-${row.primary}`}>
                      <td>
                        <Link to={row.link} className="crm-table-name-link">
                          {row.primary}
                        </Link>
                      </td>
                      <td>{row.secondary}</td>
                      <td>{row.metric}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {loading && <p className="dash-widget-note">Refreshing analytics...</p>}
    </div>
  );
}
