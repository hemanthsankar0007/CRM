const backendDealStageToUi = {
  discovery: 'Discovery',
  discussion: 'Discussion',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  closed_won: 'Closed Won',
  closed_lost: 'Closed Lost',
};

const uiDealStageToBackend = Object.fromEntries(
  Object.entries(backendDealStageToUi).map(([backend, ui]) => [ui, backend]),
);

const backendPriorityToUi = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const uiPriorityToBackend = Object.fromEntries(
  Object.entries(backendPriorityToUi).map(([backend, ui]) => [ui, backend]),
);

const backendTaskTypeToUi = {
  follow_up: 'Follow-up',
  call: 'Call',
  meeting: 'Meeting',
  email: 'Email',
  note: 'Note',
  reminder: 'Reminder',
};

const uiTaskTypeToBackend = Object.fromEntries(
  Object.entries(backendTaskTypeToUi).map(([backend, ui]) => [ui, backend]),
);

const backendTaskStatusToUi = {
  open: 'Open',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const uiTaskStatusToBackend = Object.fromEntries(
  Object.entries(backendTaskStatusToUi).map(([backend, ui]) => [ui, backend]),
);

const backendSupportStatusToUi = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const uiSupportStatusToBackend = Object.fromEntries(
  Object.entries(backendSupportStatusToUi).map(([backend, ui]) => [ui, backend]),
);

const sourceMap = {
  website: 'Website',
  referral: 'Referral',
  google_ads: 'Google Ads',
  linkedin: 'LinkedIn',
  cold_outreach: 'Cold Outreach',
  events: 'Events',
  other: 'Other',
};

const uiSourceMap = Object.fromEntries(
  Object.entries(sourceMap).map(([backend, ui]) => [ui, backend]),
);

const activityTypeToUi = {
  deal_created: 'Note',
  deal_stage_changed: 'Stage Change',
  task_created: 'Note',
  task_overdue: 'Note',
  note_created: 'Note',
  email_queued: 'Email',
};

function normalizeTimestamp(value) {
  if (!value) {
    return new Date().toISOString();
  }
  const direct = new Date(value);
  if (!Number.isNaN(direct.getTime())) {
    return direct.toISOString();
  }
  if (typeof value === 'string' && !value.endsWith('Z')) {
    const utc = new Date(`${value}Z`);
    if (!Number.isNaN(utc.getTime())) {
      return utc.toISOString();
    }
  }
  return new Date().toISOString();
}

function initials(name) {
  return (name || 'U')
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

export function normalizeUser(user) {
  const role = (user.role || 'sales').toLowerCase();
  const normalizedRole =
    role === 'admin' ? 'Admin' : role === 'support' || role === 'viewer' ? 'Support' : 'Sales';
  return {
    id: user.id,
    name: user.full_name || user.name || 'Unknown User',
    email: user.email,
    role: normalizedRole,
    canCreateCustomers: Boolean(user.can_create_customers),
    invitationPending: Boolean(user.invited),
    invitedAt: user.invite_sent_at || null,
    inviteAcceptedAt: user.invite_accepted_at || null,
    avatar: initials(user.full_name || user.name || 'U'),
  };
}

export function normalizeSource(source) {
  if (!source) {
    return 'Other';
  }
  const normalized = String(source).trim().toLowerCase().replace(/\s+/g, '_');
  return sourceMap[normalized] || 'Other';
}

export function toBackendSource(source) {
  if (!source) {
    return 'other';
  }
  const normalized = String(source).trim();
  return uiSourceMap[normalized] || normalized.toLowerCase().replace(/\s+/g, '_');
}

export function normalizeCustomer(customer) {
  const notes = (customer.notes || []).map((note) => ({
    id: note.id || `note-${Math.random().toString(36).slice(2, 8)}`,
    text: note.text || '',
    authorId: note.author_id || note.authorId || '',
    createdAt: note.created_at || note.createdAt || new Date().toISOString(),
  }));

  return {
    id: customer.id,
    firstName: customer.first_name || '',
    lastName: customer.last_name || '',
    email: customer.email || '',
    phoneNumber: customer.phone_number || '',
    jobRole: customer.job_title || '',
    source: normalizeSource(customer.source),
    score: customer.score || 3,
    ownerId: customer.owner_id || '',
    organizationIds: customer.company_ids || [],
    opportunityIds: customer.deal_ids || [],
    followUpDueDate: customer.follow_up_due_date || null,
    journeyStage: customer.journey_stage || 'New',
    leadState: customer.lead_state || 'Open',
    lifecycleStatus: customer.lifecycle_status || 'active',
    createdAt: customer.created_at || null,
    updatedAt: customer.updated_at || null,
    notes,
  };
}

export function normalizeCompany(company) {
  return {
    id: company.id,
    organizationName: company.name || '',
    name: company.name || '',
    industry: company.industry || '',
    website: company.website || '',
    assignedOwner: company.owner_id || '',
    ownerId: company.owner_id || '',
    workPhone: company.work_phone || '',
    address: company.address || '',
    employeeSize: company.employee_size || '',
    linkedProspects: company.customer_ids || [],
    linkedOpportunities: company.deal_ids || [],
  };
}

export function normalizeDeal(deal) {
  return {
    id: deal.id,
    opportunityName: deal.name || '',
    organization: deal.company_id || null,
    customerId: deal.customer_id || null,
    value: Number(deal.value || 0),
    stage: backendDealStageToUi[deal.stage] || 'Discovery',
    expectedCloseDate: deal.expected_close_date || null,
    assignedOwner: deal.owner_id || '',
    createdAt: deal.created_at || null,
    stageEnteredAt: deal.stage_entered_at || null,
    lostReason: deal.lost_reason || null,
  };
}

export function normalizeTask(task) {
  const repeatNormalized = String(task.repeat || 'none')
    .toLowerCase()
    .replace(/\s+/g, '_');
  const repeatUi =
    repeatNormalized === 'every_3_days'
      ? 'Every 3 Days'
      : repeatNormalized === 'daily'
        ? 'Daily'
        : repeatNormalized === 'weekly'
          ? 'Weekly'
          : repeatNormalized === 'monthly'
            ? 'Monthly'
            : 'None';

  return {
    id: task.id,
    taskTitle: task.title || '',
    taskType: backendTaskTypeToUi[task.task_type] || 'Follow-up',
    relatedProspect: task.customer_id || null,
    dueDate: task.due_date || null,
    assignedTo: task.assigned_to || '',
    status: backendTaskStatusToUi[task.status] || 'Open',
    priority: backendPriorityToUi[task.priority] || 'Medium',
    repeat: repeatUi,
    escalated: Boolean(task.escalated),
  };
}

export function normalizeSupportCase(caseItem) {
  return {
    id: caseItem.id,
    caseTitle: caseItem.title || '',
    relatedProspect: caseItem.customer_id || null,
    priority: backendPriorityToUi[caseItem.priority] || 'Medium',
    status: backendSupportStatusToUi[caseItem.status] || 'Open',
    assignedOwner: caseItem.owner_id || '',
  };
}

export function normalizeActivity(activity) {
  const prospectId =
    activity.entity_type === 'customer'
      ? activity.entity_id
      : activity.metadata?.customer_id || null;
  return {
    id: activity.id,
    type: activityTypeToUi[activity.activity_type] || 'Note',
    prospectId,
    userId: activity.actor_id || activity.created_by || '',
    timestamp: activity.created_at || activity.updated_at || new Date().toISOString(),
    message: activity.message || '',
  };
}

export function normalizeNotification(notification) {
  return {
    id: notification.id,
    title: notification.title || 'Workspace update',
    message: notification.message || '',
    kind: notification.kind || 'info',
    isRead: Boolean(notification.is_read),
    actorId: notification.actor_id || null,
    entityType: notification.entity_type || null,
    entityId: notification.entity_id || null,
    timestamp: normalizeTimestamp(notification.created_at || notification.updated_at),
    metadata: notification.metadata || {},
  };
}

export function toBackendDealStage(stage) {
  return uiDealStageToBackend[stage] || 'discovery';
}

export function toBackendPriority(priority) {
  return uiPriorityToBackend[priority] || 'medium';
}

export function toBackendTaskType(taskType) {
  return uiTaskTypeToBackend[taskType] || 'follow_up';
}

export function toBackendTaskStatus(status) {
  return uiTaskStatusToBackend[status] || 'open';
}

export function toBackendSupportStatus(status) {
  return uiSupportStatusToBackend[status] || 'open';
}

export function toBackendRepeat(repeat) {
  if (!repeat) {
    return 'none';
  }
  const normalized = String(repeat).trim().toLowerCase();
  if (normalized === 'every 3 days' || normalized === 'every_3_days') {
    return 'every_3_days';
  }
  if (['daily', 'weekly', 'monthly', 'none'].includes(normalized)) {
    return normalized;
  }
  return normalized.replace(/\s+/g, '_');
}

export function toBackendRole(role) {
  if (!role) {
    return 'sales';
  }
  const normalized = String(role).toLowerCase();
  if (normalized === 'admin') {
    return 'admin';
  }
  if (normalized === 'support') {
    return 'support';
  }
  if (normalized === 'viewer') {
    return 'viewer';
  }
  return 'sales';
}
