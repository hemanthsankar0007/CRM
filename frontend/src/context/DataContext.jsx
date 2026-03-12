import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiRequest } from '../utils/api';
import {
  normalizeActivity,
  normalizeCompany,
  normalizeCustomer,
  normalizeDeal,
  normalizeNotification,
  normalizeSupportCase,
  normalizeTask,
  normalizeUser,
  toBackendDealStage,
  toBackendPriority,
  toBackendRepeat,
  toBackendRole,
  toBackendSource,
  toBackendSupportStatus,
  toBackendTaskStatus,
  toBackendTaskType,
} from '../utils/entityMappers';

const DataContext = createContext(null);

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeWebsite(website) {
  if (!website) {
    return null;
  }
  const trimmed = website.trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function deriveLifecycleStatus(journeyStage, leadState) {
  if (leadState === 'Disqualified') {
    return 'disqualified';
  }
  if (journeyStage === 'Lost') {
    return 'lost';
  }
  if (leadState === 'Converted' || journeyStage === 'Won') {
    return 'converted';
  }
  return 'active';
}

function mapQuickStatusToJourney(status) {
  if (
    status === 'New' ||
    status === 'Engaged' ||
    status === 'Qualified' ||
    status === 'Proposal Sent' ||
    status === 'Won' ||
    status === 'Lost'
  ) {
    return status;
  }
  if (status === 'Talking') {
    return 'Engaged';
  }
  if (status === 'Interested') {
    return 'Qualified';
  }
  if (status === 'Won') {
    return 'Won';
  }
  if (status === 'Lost') {
    return 'Lost';
  }
  return 'New';
}

function mapQuickStatusToLeadState(status) {
  if (status === 'Won') {
    return 'Converted';
  }
  if (status === 'Lost') {
    return 'Disqualified';
  }
  return 'Open';
}

function buildRevenueSeries(opportunities) {
  const months = [];
  const now = new Date();

  for (let index = 5; index >= 0; index -= 1) {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`;
    months.push({
      key,
      month: monthDate.toLocaleDateString('en-IN', { month: 'short' }),
      amount: 0,
    });
  }

  const byKey = new Map(months.map((month) => [month.key, month]));

  opportunities
    .filter((opportunity) => opportunity.stage === 'Closed Won')
    .forEach((opportunity) => {
      const dateValue = opportunity.expectedCloseDate || opportunity.stageEnteredAt || opportunity.createdAt;
      if (!dateValue) {
        return;
      }
      const date = new Date(dateValue);
      if (Number.isNaN(date.getTime())) {
        return;
      }
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const item = byKey.get(key);
      if (item) {
        item.amount += Number(opportunity.value || 0);
      }
    });

  return months;
}

function generateInvitePassword(length = 16) {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const values = new Uint8Array(length);

  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
  } else {
    for (let index = 0; index < length; index += 1) {
      values[index] = Math.floor(Math.random() * 256);
    }
  }

  let password = 'Tmp#';
  for (let index = 0; index < values.length; index += 1) {
    password += charset[values[index] % charset.length];
  }
  return password;
}

export function DataProvider({ children }) {
  const { isAuthenticated, token, user, organization, syncAuth } = useAuth();

  const [users, setUsers] = useState([]);
  const [prospects, setProspects] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [opportunities, setOpportunities] = useState([]);
  const [supportCases, setSupportCases] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activities, setActivities] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [oauthStatus, setOauthStatus] = useState({ google: { connected: false, email: null } });

  const sortByTimestampDesc = useCallback((items) => {
    return [...items].sort((first, second) => {
      const firstTime = new Date(first.timestamp || 0).getTime();
      const secondTime = new Date(second.timestamp || 0).getTime();
      return secondTime - firstTime;
    });
  }, []);

  const resetData = useCallback(() => {
    setUsers([]);
    setProspects([]);
    setOrganizations([]);
    setOpportunities([]);
    setSupportCases([]);
    setTasks([]);
    setActivities([]);
    setNotifications([]);
    setUnreadNotificationCount(0);
    setLoading(false);
    setError('');
    setOauthStatus({ google: { connected: false, email: null } });
  }, []);

  const loadAllData = useCallback(async () => {
    if (!isAuthenticated || !token) {
      resetData();
      return;
    }
    if (user?.invitationPending) {
      setUsers(user ? [user] : []);
      setProspects([]);
      setOrganizations([]);
      setOpportunities([]);
      setSupportCases([]);
      setTasks([]);
      setActivities([]);
      setNotifications([]);
      setUnreadNotificationCount(0);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const usersResponse = await apiRequest('/users', { token }).catch((requestError) => {
        if (requestError?.status === 403) {
          return [];
        }
        throw requestError;
      });
      const [
        customersResponse,
        companiesResponse,
        dealsResponse,
        tasksResponse,
        supportResponse,
        activitiesResponse,
        notificationsResponse,
      ] =
        await Promise.all([
          apiRequest('/customers', { token }),
          apiRequest('/companies', { token }),
          apiRequest('/deals', { token }),
          apiRequest('/tasks', { token }),
          apiRequest('/support', { token }),
          apiRequest('/activities', { token }),
          apiRequest('/notifications', { token }).catch(() => ({ items: [], unread_count: 0 })),
        ]);

      const normalizedUsers = asArray(usersResponse).map(normalizeUser);
      if (!normalizedUsers.length && user) {
        normalizedUsers.push({
          id: user.id || 'self',
          name: user.name || 'Current User',
          email: user.email || '',
          role: user.role || 'Sales',
          avatar:
            (user.name || 'U')
              .split(' ')
              .slice(0, 2)
              .map((part) => part[0] || '')
              .join('')
              .toUpperCase() || 'U',
        });
      }

      setUsers(normalizedUsers);
      setProspects(asArray(customersResponse).map(normalizeCustomer));
      setOrganizations(asArray(companiesResponse).map(normalizeCompany));
      setOpportunities(asArray(dealsResponse).map(normalizeDeal));
      setTasks(asArray(tasksResponse).map(normalizeTask));
      setSupportCases(asArray(supportResponse).map(normalizeSupportCase));
      setActivities(asArray(activitiesResponse).map(normalizeActivity));
      setNotifications(
        sortByTimestampDesc(asArray(notificationsResponse?.items).map(normalizeNotification)),
      );
      setUnreadNotificationCount(Number(notificationsResponse?.unread_count || 0));
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : 'Unable to load workspace data';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, resetData, sortByTimestampDesc, token, user]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      resetData();
      return;
    }
    loadAllData();
  }, [isAuthenticated, token, resetData, loadAllData]);

  const loadOauthStatus = useCallback(async () => {
    if (!isAuthenticated || !token) return;
    try {
      const status = await apiRequest('/oauth/status', { token });
      setOauthStatus(status);
    } catch {
      // non-fatal — OAuth status is optional
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    loadOauthStatus();
  }, [loadOauthStatus]);

  const disconnectOAuth = useCallback(
    async (provider) => {
      await apiRequest(`/oauth/${provider}/disconnect`, { method: 'DELETE', token });
      await loadOauthStatus();
    },
    [token, loadOauthStatus],
  );

  const runMutation = useCallback(
    async (mutationFn, { reload = true } = {}) => {
      if (!token) {
        throw new Error('Not authenticated');
      }
      setError('');
      try {
        const result = await mutationFn();
        if (reload) {
          await loadAllData();
        }
        return result;
      } catch (mutationError) {
        const message = mutationError instanceof Error ? mutationError.message : 'Action failed';
        setError(message);
        throw mutationError;
      }
    },
    [loadAllData, token],
  );

  const createOrFindCompanyByName = useCallback(
    async ({ companyName, ownerId }) => {
      const normalizedName = companyName?.trim();
      if (!normalizedName) {
        return null;
      }
      const existing = organizations.find(
        (company) => company.organizationName.toLowerCase() === normalizedName.toLowerCase(),
      );
      if (existing) {
        return existing.id;
      }
      const created = await apiRequest('/companies', {
        method: 'POST',
        token,
        body: {
          name: normalizedName,
          industry: null,
          website: null,
          owner_id: ownerId,
          work_phone: null,
          address: null,
          employee_size: null,
          customer_ids: [],
        },
      });
      return created?.id || null;
    },
    [organizations, token],
  );

  const addTeamMember = useCallback(
    async ({ name, email, role, canCreateCustomers }) => {
      const temporaryPassword = generateInvitePassword();
      await runMutation(async () => {
        await apiRequest('/users', {
          method: 'POST',
          token,
          body: {
            full_name: name.trim(),
            email: email.trim().toLowerCase(),
            password: temporaryPassword,
            role: toBackendRole(role),
            ...(typeof canCreateCustomers === 'boolean'
              ? { can_create_customers: canCreateCustomers }
              : {}),
          },
        });
      });
    },
    [runMutation, token],
  );

  const updateTeamMemberRole = useCallback(
    async (memberId, role) => {
      await runMutation(async () => {
        await apiRequest(`/users/${memberId}`, {
          method: 'PATCH',
          token,
          body: {
            role: toBackendRole(role),
          },
        });
      });
    },
    [runMutation, token],
  );

  const updateTeamMemberCustomerPermission = useCallback(
    async (memberId, canCreateCustomers) => {
      await runMutation(async () => {
        await apiRequest(`/users/${memberId}`, {
          method: 'PATCH',
          token,
          body: {
            can_create_customers: Boolean(canCreateCustomers),
          },
        });
      });
    },
    [runMutation, token],
  );

  const removeTeamMember = useCallback(
    async (memberId) => {
      await runMutation(async () => {
        await apiRequest(`/users/${memberId}`, {
          method: 'DELETE',
          token,
        });
      });
    },
    [runMutation, token],
  );

  const acceptTeamInvite = useCallback(async () => {
    if (!token || !isAuthenticated || !user?.invitationPending) {
      return;
    }
    await apiRequest('/users/invitations/accept', {
      method: 'POST',
      token,
    });

    const me = await apiRequest('/users/me', { token });
    const normalizedUser = normalizeUser(me);
    syncAuth({
      isAuthenticated: true,
      token,
      user: normalizedUser,
      organization: {
        id: me.organization_id,
        name: organization?.name || 'KlyroCRM Workspace',
        adminName: normalizedUser.name,
        adminEmail: normalizedUser.email,
        plan: organization?.plan || 'Free',
      },
      preferences: {
        dailyDigestEmail: true,
      },
    });
    await loadAllData();
  }, [isAuthenticated, loadAllData, organization?.name, organization?.plan, syncAuth, token, user?.invitationPending]);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setNotifications([]);
      setUnreadNotificationCount(0);
      return;
    }
    try {
      const response = await apiRequest('/notifications', { token });
      setNotifications(sortByTimestampDesc(asArray(response?.items).map(normalizeNotification)));
      setUnreadNotificationCount(Number(response?.unread_count || 0));
    } catch {
      // Non-fatal; notifications should not block app usage.
    }
  }, [isAuthenticated, sortByTimestampDesc, token]);

  const markNotificationRead = useCallback(
    async (notificationId) => {
      if (!notificationId || !token) {
        return;
      }
      try {
        await apiRequest(`/notifications/${notificationId}/read`, {
          method: 'PATCH',
          token,
        });
        await refreshNotifications();
      } catch {
        // ignore individual read failures in UI interaction
      }
    },
    [refreshNotifications, token],
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      await apiRequest('/notifications/read-all', {
        method: 'POST',
        token,
      });
      await refreshNotifications();
    } catch {
      // ignore mark-all failures in UI interaction
    }
  }, [refreshNotifications, token]);

  const clearNotifications = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      await apiRequest('/notifications', {
        method: 'DELETE',
        token,
      });
      await refreshNotifications();
    } catch {
      // ignore clear failures in UI interaction
    }
  }, [refreshNotifications, token]);

  const deleteNotification = useCallback(
    async (notificationId) => {
      if (!notificationId || !token) {
        return;
      }
      try {
        await apiRequest(`/notifications/${notificationId}`, {
          method: 'DELETE',
          token,
        });
        await refreshNotifications();
      } catch {
        // ignore delete failures in UI interaction
      }
    },
    [refreshNotifications, token],
  );

  const updateProspect = useCallback(
    async (prospectId, updates) => {
      const prospect = prospects.find((item) => item.id === prospectId);
      if (!prospect) {
        return;
      }

      const nextJourneyStage = updates.journeyStage ?? prospect.journeyStage;
      const nextLeadState = updates.leadState ?? prospect.leadState;

      const payload = {};
      if (Object.hasOwn(updates, 'firstName')) payload.first_name = updates.firstName;
      if (Object.hasOwn(updates, 'lastName')) payload.last_name = updates.lastName;
      if (Object.hasOwn(updates, 'phoneNumber')) payload.phone_number = updates.phoneNumber || null;
      if (Object.hasOwn(updates, 'jobRole')) payload.job_title = updates.jobRole || null;
      if (Object.hasOwn(updates, 'source')) payload.source = toBackendSource(updates.source);
      if (Object.hasOwn(updates, 'score')) payload.score = updates.score;
      if (Object.hasOwn(updates, 'ownerId')) payload.owner_id = updates.ownerId;
      if (Object.hasOwn(updates, 'organizationIds')) payload.company_ids = updates.organizationIds || [];
      if (Object.hasOwn(updates, 'opportunityIds')) payload.deal_ids = updates.opportunityIds || [];
      if (Object.hasOwn(updates, 'followUpDueDate')) {
        payload.follow_up_due_date = updates.followUpDueDate || null;
      }
      if (Object.hasOwn(updates, 'journeyStage')) payload.journey_stage = updates.journeyStage;
      if (Object.hasOwn(updates, 'leadState')) payload.lead_state = updates.leadState;
      if (Object.hasOwn(updates, 'journeyStage') || Object.hasOwn(updates, 'leadState')) {
        payload.lifecycle_status = deriveLifecycleStatus(nextJourneyStage, nextLeadState);
      }

      if (!Object.keys(payload).length) {
        return;
      }

      await runMutation(async () => {
        await apiRequest(`/customers/${prospectId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      });
    },
    [prospects, runMutation, token],
  );

  const addProspectNote = useCallback(
    async ({ prospectId, text }) => {
      if (!text?.trim()) {
        return;
      }
      await runMutation(async () => {
        await apiRequest(`/customers/${prospectId}/notes`, {
          method: 'POST',
          token,
          body: { text: text.trim() },
        });
      });
    },
    [runMutation, token],
  );

  const updateOpportunityStage = useCallback(
    async (opportunityId, nextStage, lostReason = null) => {
      if (!token) throw new Error('Not authenticated');

      // Optimistic update — patch local state immediately so the UI doesn't flicker
      setOpportunities((prev) =>
        prev.map((o) =>
          o.id === opportunityId
            ? { ...o, stage: nextStage, ...(nextStage === 'Closed Lost' ? { lostReason: lostReason || 'Other' } : {}) }
            : o,
        ),
      );

      try {
        await apiRequest(`/deals/${opportunityId}/stage`, {
          method: 'PATCH',
          token,
          body: {
            stage: toBackendDealStage(nextStage),
            ...(nextStage === 'Closed Lost' ? { lost_reason: lostReason || 'Other' } : {}),
          },
        });
      } catch (err) {
        // Revert on failure by reloading from server
        await loadAllData();
        throw err;
      }
    },
    [loadAllData, token],
  );

  const addPerson = useCallback(
    async ({ fullName, email, phone, companyName, status, source, ownerId, skipRefresh = false }) => {
      const parts = (fullName || '').trim().split(' ').filter(Boolean);
      const firstName = parts[0] || 'New';
      const lastName = parts.slice(1).join(' ') || 'Customer';
      const assignedOwner = ownerId || user?.id || users[0]?.id;

      await runMutation(async () => {
        const companyId = await createOrFindCompanyByName({ companyName, ownerId: assignedOwner });
        const journeyStage = mapQuickStatusToJourney(status);
        const leadState = mapQuickStatusToLeadState(status);

        await apiRequest('/customers', {
          method: 'POST',
          token,
          body: {
            first_name: firstName,
            last_name: lastName,
            email: email?.trim().toLowerCase() || `${Date.now()}@example.com`,
            phone_number: phone || null,
            job_title: null,
            source: toBackendSource(source || 'Other'),
            score: 3,
            owner_id: assignedOwner,
            company_ids: companyId ? [companyId] : [],
            follow_up_due_date: null,
            journey_stage: journeyStage,
            lead_state: leadState,
            lifecycle_status: deriveLifecycleStatus(journeyStage, leadState),
          },
        });
      }, { reload: !skipRefresh });
    },
    [createOrFindCompanyByName, runMutation, token, user?.id, users],
  );

  const addCompany = useCallback(
    async ({
      name,
      industry,
      website,
      ownerId,
      workPhone,
      address,
      employeeSize,
      customerIds = [],
      skipRefresh = false,
    }) => {
      const assignedOwner = ownerId || user?.id || users[0]?.id;
      await runMutation(async () => {
        await apiRequest('/companies', {
          method: 'POST',
          token,
          body: {
            name: name.trim(),
            industry: industry || null,
            website: normalizeWebsite(website),
            owner_id: assignedOwner,
            work_phone: workPhone?.trim() || null,
            address: address?.trim() || null,
            employee_size: employeeSize || null,
            customer_ids: customerIds || [],
          },
        });
      }, { reload: !skipRefresh });
    },
    [runMutation, token, user?.id, users],
  );

  const updateCompany = useCallback(
    async (companyId, updates) => {
      const payload = {};
      if (Object.hasOwn(updates, 'name')) payload.name = updates.name?.trim();
      if (Object.hasOwn(updates, 'industry')) payload.industry = updates.industry || null;
      if (Object.hasOwn(updates, 'website')) payload.website = normalizeWebsite(updates.website);
      if (Object.hasOwn(updates, 'ownerId')) payload.owner_id = updates.ownerId;
      if (Object.hasOwn(updates, 'workPhone')) payload.work_phone = updates.workPhone?.trim() || null;
      if (Object.hasOwn(updates, 'address')) payload.address = updates.address?.trim() || null;
      if (Object.hasOwn(updates, 'employeeSize')) payload.employee_size = updates.employeeSize || null;
      if (Object.hasOwn(updates, 'customerIds')) payload.customer_ids = updates.customerIds || [];

      if (!Object.keys(payload).length) {
        return;
      }

      await runMutation(async () => {
        await apiRequest(`/companies/${companyId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      });
    },
    [runMutation, token],
  );

  const addDeal = useCallback(
    async ({ title, personId, companyId, value, stage, expectedCloseDate, ownerId }) => {
      const assignedOwner = ownerId || user?.id || users[0]?.id;
      await runMutation(async () => {
        let resolvedCompanyId = companyId || null;
        if (companyId && companyId.startsWith('__new__:')) {
          const newName = companyId.replace('__new__:', '').trim();
          resolvedCompanyId = await createOrFindCompanyByName({
            companyName: newName,
            ownerId: assignedOwner,
          });
        }

        const createdDeal = await apiRequest('/deals', {
          method: 'POST',
          token,
          body: {
            name: title.trim(),
            company_id: resolvedCompanyId || null,
            customer_id: personId || null,
            owner_id: assignedOwner,
            value: Number(value) || 0,
            stage: toBackendDealStage(stage || 'Discovery'),
            expected_close_date: expectedCloseDate || null,
          },
        });

        if (personId) {
          const linkedProspect = prospects.find((prospect) => prospect.id === personId);
          const nextDeals = Array.from(
            new Set([...(linkedProspect?.opportunityIds || []), createdDeal.id]),
          );
          await apiRequest(`/customers/${personId}`, {
            method: 'PATCH',
            token,
            body: { deal_ids: nextDeals },
          });
        }

        if (resolvedCompanyId) {
          const linkedCompany = organizations.find((item) => item.id === resolvedCompanyId);
          const nextDeals = Array.from(
            new Set([...(linkedCompany?.linkedOpportunities || []), createdDeal.id]),
          );
          await apiRequest(`/companies/${resolvedCompanyId}`, {
            method: 'PATCH',
            token,
            body: { deal_ids: nextDeals },
          });
        }
      });
    },
    [createOrFindCompanyByName, organizations, prospects, runMutation, token, user?.id, users],
  );

  const updateDeal = useCallback(
    async (dealId, updates) => {
      const payload = {};
      if (Object.hasOwn(updates, 'title')) payload.name = updates.title.trim();
      if (Object.hasOwn(updates, 'personId')) payload.customer_id = updates.personId || null;
      if (Object.hasOwn(updates, 'companyId')) payload.company_id = updates.companyId || null;
      if (Object.hasOwn(updates, 'ownerId')) payload.owner_id = updates.ownerId;
      if (Object.hasOwn(updates, 'value')) payload.value = Number(updates.value) || 0;
      if (Object.hasOwn(updates, 'expectedCloseDate')) {
        payload.expected_close_date = updates.expectedCloseDate || null;
      }

      if (!Object.keys(payload).length) {
        return;
      }

      await runMutation(async () => {
        await apiRequest(`/deals/${dealId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      });
    },
    [runMutation, token],
  );

  const deleteProspect = useCallback(
    async (prospectId) => {
      if (!prospectId) {
        return;
      }
      await runMutation(async () => {
        await apiRequest(`/customers/${prospectId}`, {
          method: 'DELETE',
          token,
        });
      });
    },
    [runMutation, token],
  );

  const deleteDeal = useCallback(
    async (dealId) => {
      if (!dealId) {
        return;
      }
      await runMutation(async () => {
        await apiRequest(`/deals/${dealId}`, {
          method: 'DELETE',
          token,
        });
      });
    },
    [runMutation, token],
  );

  const addFollowUp = useCallback(
    async ({
      title,
      taskTitle,
      taskType,
      relatedPersonId,
      relatedProspect,
      dueDate,
      assignedTo,
      ownerId,
      priority,
      repeat,
    }) => {
      const relatedCustomerId = relatedPersonId || relatedProspect || null;
      const assignedOwner = assignedTo || ownerId || user?.id || users[0]?.id;
      const titleValue = taskTitle || title || '';
      if (!titleValue.trim()) {
        return;
      }

      const repeatValue = organization?.plan === 'Premium' ? repeat || 'None' : 'None';

      await runMutation(async () => {
        await apiRequest('/tasks', {
          method: 'POST',
          token,
          body: {
            title: titleValue.trim(),
            task_type: toBackendTaskType(taskType || 'Follow-up'),
            priority: toBackendPriority(priority || 'Medium'),
            due_date: dueDate || getTodayIsoDate(),
            assigned_to: assignedOwner,
            customer_id: relatedCustomerId,
            deal_id: null,
            repeat: toBackendRepeat(repeatValue),
          },
        });
      });
    },
    [organization?.plan, runMutation, token, user?.id, users],
  );

  const addSupportCase = useCallback(
    async ({ title, personId, priority, assignedTo, ownerId }) => {
      const resolvedOwner = assignedTo || ownerId || user?.id || users[0]?.id || null;
      await runMutation(async () => {
        await apiRequest('/support', {
          method: 'POST',
          token,
          body: {
            title: title.trim(),
            description: null,
            customer_id: personId || null,
            owner_id: resolvedOwner,
            priority: toBackendPriority(priority || 'Medium'),
          },
        });
      });
    },
    [runMutation, token, user?.id, users],
  );

  const updateSupportCase = useCallback(
    async (caseId, updates) => {
      const payload = {};
      if (Object.hasOwn(updates, 'caseTitle')) payload.title = updates.caseTitle.trim();
      if (Object.hasOwn(updates, 'description')) payload.description = updates.description || null;
      if (Object.hasOwn(updates, 'personId')) payload.customer_id = updates.personId || null;
      if (Object.hasOwn(updates, 'ownerId')) payload.owner_id = updates.ownerId || null;
      if (Object.hasOwn(updates, 'priority')) payload.priority = toBackendPriority(updates.priority);
      if (Object.hasOwn(updates, 'status')) payload.status = toBackendSupportStatus(updates.status);

      if (!Object.keys(payload).length) {
        return;
      }

      await runMutation(async () => {
        await apiRequest(`/support/${caseId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      });
    },
    [runMutation, token],
  );

  const updateTask = useCallback(
    async (taskId, updates) => {
      const payload = {};
      if (Object.hasOwn(updates, 'taskTitle')) payload.title = updates.taskTitle.trim();
      if (Object.hasOwn(updates, 'taskType')) payload.task_type = toBackendTaskType(updates.taskType);
      if (Object.hasOwn(updates, 'priority')) payload.priority = toBackendPriority(updates.priority);
      if (Object.hasOwn(updates, 'status')) payload.status = toBackendTaskStatus(updates.status);
      if (Object.hasOwn(updates, 'dueDate')) payload.due_date = updates.dueDate;
      if (Object.hasOwn(updates, 'assignedTo')) payload.assigned_to = updates.assignedTo;
      if (Object.hasOwn(updates, 'relatedProspect')) payload.customer_id = updates.relatedProspect || null;
      if (Object.hasOwn(updates, 'repeat')) payload.repeat = toBackendRepeat(updates.repeat);

      if (!Object.keys(payload).length) {
        return;
      }

      await runMutation(async () => {
        await apiRequest(`/tasks/${taskId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      });
    },
    [runMutation, token],
  );

  const completeTask = useCallback(
    async (taskId) => {
      await runMutation(async () => {
        await apiRequest(`/tasks/${taskId}`, {
          method: 'PATCH',
          token,
          body: {
            status: toBackendTaskStatus('Completed'),
          },
        });
      });
    },
    [runMutation, token],
  );

  const deleteTask = useCallback(
    async (taskId) => {
      await runMutation(async () => {
        await apiRequest(`/tasks/${taskId}`, {
          method: 'DELETE',
          token,
        });
      });
    },
    [runMutation, token],
  );

  const generateEmailWithAI = useCallback(
    async ({ customerName, dealStage, product, lastInteraction, tone, userNotes, customerId, entityType }) => {
      if (!customerName?.trim()) {
        throw new Error('Customer name is required to generate an AI email');
      }
      if (!token) {
        throw new Error('Not authenticated');
      }

      setError('');
      try {
        return await apiRequest('/ai/generate-email', {
          method: 'POST',
          token,
          body: {
            customer_name: customerName.trim(),
            deal_stage: dealStage?.trim() || 'Discussion',
            product: product?.trim() || 'KlyroCRM solution',
            last_interaction: lastInteraction?.trim() || 'No recent interaction logged.',
            tone: tone?.trim() || 'professional',
            user_notes: userNotes?.trim() || '',
            ...(customerId ? { customer_id: customerId, entity_type: entityType || 'customer' } : {}),
          },
        });
      } catch (generationError) {
        const message = generationError instanceof Error ? generationError.message : 'Could not generate AI email';
        setError(message);
        throw generationError;
      }
    },
    [token],
  );

  const sendEmail = useCallback(
    async ({
      to,
      subject,
      body,
      relatedProspectId,
      scheduledFor = null,
      provider: requestedProvider = null,
      extra = {},
    }) => {
      if (!to || !subject || !body) {
        return;
      }
      return runMutation(async () => {
        // Pick the best available OAuth provider; fall back to SES for system emails
        let provider = requestedProvider || 'ses';
        if (!requestedProvider && oauthStatus?.google?.connected) provider = 'gmail';
        const recipients = Array.isArray(to)
          ? to.map((item) => String(item || '').trim()).filter(Boolean)
          : [String(to).trim()].filter(Boolean);
        if (!recipients.length) {
          return;
        }

        const createdJob = await apiRequest('/emails/jobs', {
          method: 'POST',
          token,
          body: {
            to: recipients,
            subject,
            html_body: `<p>${body.replace(/\n/g, '<br />')}</p>`,
            sender_user_id: user?.id,
            provider,
            type: 'user',
            scheduled_for: scheduledFor || null,
            extra,
          },
        });
        if (relatedProspectId && recipients.length === 1) {
          const actionLabel = scheduledFor ? 'Email scheduled' : 'Email sent';
          await apiRequest(`/customers/${relatedProspectId}/notes`, {
            method: 'POST',
            token,
            body: {
              text: `${actionLabel} to ${recipients[0]}. Subject: "${subject}"`,
            },
          });
        }
        return createdJob;
      });
    },
    [runMutation, token, user, oauthStatus],
  );

  const revenue = useMemo(() => buildRevenueSeries(opportunities), [opportunities]);

  const value = useMemo(
    () => ({
      users,
      prospects,
      organizations,
      opportunities,
      supportCases,
      tasks,
      activities,
      notifications,
      unreadNotificationCount,
      revenue,
      loading,
      error,
      refreshData: loadAllData,
      refreshNotifications,
      addTeamMember,
      updateTeamMemberRole,
      updateTeamMemberCustomerPermission,
      removeTeamMember,
      acceptTeamInvite,
      updateProspect,
      addProspectNote,
      updateOpportunityStage,
      addPerson,
      addCompany,
      updateCompany,
      addDeal,
      updateDeal,
      deleteDeal,
      deleteProspect,
      addFollowUp,
      addSupportCase,
      updateSupportCase,
      updateTask,
      completeTask,
      deleteTask,
      sendEmail,
      generateEmailWithAI,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
      deleteNotification,
      oauthStatus,
      disconnectOAuth,
      refreshOAuthStatus: loadOauthStatus,
    }),
    [
      users,
      prospects,
      organizations,
      opportunities,
      supportCases,
      tasks,
      activities,
      notifications,
      unreadNotificationCount,
      revenue,
      loading,
      error,
      loadAllData,
      refreshNotifications,
      addTeamMember,
      updateTeamMemberRole,
      updateTeamMemberCustomerPermission,
      removeTeamMember,
      acceptTeamInvite,
      updateProspect,
      addProspectNote,
      updateOpportunityStage,
      addPerson,
      addCompany,
      updateCompany,
      addDeal,
      updateDeal,
      deleteDeal,
      deleteProspect,
      addFollowUp,
      addSupportCase,
      updateSupportCase,
      updateTask,
      completeTask,
      deleteTask,
      sendEmail,
      generateEmailWithAI,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
      deleteNotification,
      oauthStatus,
      disconnectOAuth,
      loadOauthStatus,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used inside DataProvider.');
  }
  return context;
}
