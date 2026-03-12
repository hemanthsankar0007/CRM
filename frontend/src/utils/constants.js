const ROUTE_TITLES = {
  '/dashboard': {
    title: 'Overview',
    subtitle: 'Sales pulse at a glance.',
  },
  '/prospects': {
    title: 'Customers',
    subtitle: 'Track people and move conversations forward.',
  },
  '/organizations': {
    title: 'Companies',
    subtitle: 'Manage companies linked to your pipeline.',
  },
  '/opportunities': {
    title: 'Deals',
    subtitle: 'Follow deals from discovery to close.',
  },
  '/support-cases': {
    title: 'Support Cases',
    subtitle: 'Keep customer issues visible and assigned.',
  },
  '/activities': {
    title: 'Activities',
    subtitle: 'Global timeline across calls, emails, and notes.',
  },
  '/tasks': {
    title: 'Tasks',
    subtitle: 'Stay ahead on follow-ups and next actions.',
  },
  '/revenue': {
    title: 'Reports',
    subtitle: 'Analytics, funnels, and performance insights.',
  },
  '/automation': {
    title: 'Automation',
    subtitle: 'Build follow-up workflows and campaign rules.',
  },
  '/team': {
    title: 'Team',
    subtitle: 'Invite members and manage roles.',
  },
  '/settings': {
    title: 'Settings',
    subtitle: 'Organization preferences and plan details.',
  },
};

export function getRouteMeta(pathname) {
  if (pathname.startsWith('/prospects/')) {
    return {
      title: 'Contact Profile',
      subtitle: 'Everything tied to this contact in one view.',
    };
  }

  return ROUTE_TITLES[pathname] ?? {
    title: 'KlyroCRM',
    subtitle: 'Simplified sales management platform.',
  };
}

export const opportunityStages = [
  'Discovery',
  'Discussion',
  'Proposal',
  'Negotiation',
  'Closed Won',
  'Closed Lost',
];

export const weightedForecastProbability = {
  Discovery: 0.3,
  Discussion: 0.5,
  Proposal: 0.6,
  Negotiation: 0.8,
  'Closed Won': 1,
  'Closed Lost': 0,
};

export const prospectSources = [
  'Website',
  'Referral',
  'Google Ads',
  'LinkedIn',
  'Cold Outreach',
  'Events',
  'Other',
];
