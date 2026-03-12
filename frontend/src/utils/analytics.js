export const FUNNEL_STAGE_ORDER = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won'];

export const LEAD_SOURCE_ORDER = [
  'Website',
  'Referral',
  'Google Ads',
  'LinkedIn',
  'Cold Outreach',
  'Events',
  'Other',
];

function normalizedKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function toDate(value) {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

export function startOfDay(dateValue) {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function endOfDay(dateValue) {
  const date = new Date(dateValue);
  date.setHours(23, 59, 59, 999);
  return date;
}

export function normalizeLeadSource(source) {
  const key = normalizedKey(source);
  if (key === 'website') return 'Website';
  if (key === 'referral') return 'Referral';
  if (key === 'google_ads' || key === 'googleads') return 'Google Ads';
  if (key === 'linkedin') return 'LinkedIn';
  if (key === 'cold_outreach') return 'Cold Outreach';
  if (key === 'events' || key === 'event') return 'Events';
  return 'Other';
}

export function getProspectDisplayName(prospect) {
  if (!prospect) {
    return 'Unknown';
  }
  const fullName = `${prospect.firstName || ''} ${prospect.lastName || ''}`.trim();
  return fullName || prospect.email || 'Unknown';
}

export function buildDealsByCustomer(opportunities) {
  const byCustomer = new Map();
  opportunities.forEach((deal) => {
    if (!deal.customerId) {
      return;
    }
    const current = byCustomer.get(deal.customerId) || [];
    current.push(deal);
    byCustomer.set(deal.customerId, current);
  });
  return byCustomer;
}

export function classifyProspectFunnelStage(prospect, relatedDeals) {
  if (!prospect) {
    return null;
  }

  const stage = String(prospect.journeyStage || '').trim();
  const leadState = String(prospect.leadState || '').trim();

  if (leadState === 'Disqualified' || stage === 'Lost') {
    return null;
  }

  const hasWonDeal = relatedDeals.some((deal) => deal.stage === 'Closed Won');
  if (leadState === 'Converted' || stage === 'Won' || hasWonDeal) {
    return 'Won';
  }

  if (relatedDeals.some((deal) => deal.stage === 'Negotiation')) {
    return 'Negotiation';
  }

  if (stage === 'Proposal Sent' || relatedDeals.some((deal) => deal.stage === 'Proposal')) {
    return 'Proposal';
  }

  if (stage === 'Qualified' || relatedDeals.some((deal) => deal.stage === 'Discussion')) {
    return 'Qualified';
  }

  return 'Lead';
}

export function buildDateRange({ preset, customStart, customEnd, now = new Date() }) {
  const end = endOfDay(now);

  if (preset === 'this_week') {
    const start = startOfDay(now);
    start.setDate(start.getDate() - 6);
    return { start, end };
  }

  if (preset === 'this_month') {
    const start = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    return { start, end };
  }

  if (preset === 'last_3_months') {
    const start = startOfDay(new Date(now.getFullYear(), now.getMonth() - 2, 1));
    return { start, end };
  }

  const fallbackStart = startOfDay(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  const parsedStart = toDate(customStart);
  const parsedEnd = toDate(customEnd);
  const safeStart = parsedStart ? startOfDay(parsedStart) : fallbackStart;
  const safeEnd = parsedEnd ? endOfDay(parsedEnd) : end;
  if (safeStart > safeEnd) {
    return { start: startOfDay(safeEnd), end: endOfDay(safeStart) };
  }
  return { start: safeStart, end: safeEnd };
}

export function isWithinRange(value, range) {
  const date = toDate(value);
  if (!date) {
    return false;
  }
  return date >= range.start && date <= range.end;
}

export function dealIsClosed(deal) {
  return deal.stage === 'Closed Won' || deal.stage === 'Closed Lost';
}

export function getDealCloseDate(deal) {
  return deal.stageEnteredAt || deal.expectedCloseDate || deal.createdAt || null;
}

export function getAgeInDays(value, reference = new Date()) {
  const start = toDate(value);
  if (!start) {
    return 0;
  }
  const diffMs = startOfDay(reference).getTime() - startOfDay(start).getTime();
  if (diffMs <= 0) {
    return 0;
  }
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}
