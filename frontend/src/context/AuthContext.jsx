import { createContext, useContext, useMemo, useState } from 'react';
import { apiRequest } from '../utils/api';
import { normalizeUser } from '../utils/entityMappers';

const AuthContext = createContext(null);

const AUTH_KEY = 'klyrocrm_auth';
export const WELCOME_MODAL_SESSION_KEY = 'klyrocrm_show_welcome_modal';
const LEGACY_AUTH_KEYS = ['salesos_auth', 'launchos_auth'];

const defaultAuthState = {
  isAuthenticated: false,
  token: null,
  user: null,
  organization: null,
  preferences: {
    dailyDigestEmail: true,
  },
};

function normalizeAuthState(state) {
  if (!state || !state.isAuthenticated || !state.token) {
    return defaultAuthState;
  }

  return {
    isAuthenticated: true,
    token: state.token,
    user: state.user || null,
    organization: {
      id: state.organization?.id || '',
      name: state.organization?.name || 'KlyroCRM Workspace',
      adminName: state.organization?.adminName || state.user?.name || '',
      adminEmail: state.organization?.adminEmail || state.user?.email || '',
      plan: state.organization?.plan || 'Free',
    },
    preferences: {
      dailyDigestEmail: state.preferences?.dailyDigestEmail ?? true,
    },
  };
}

function getInitialAuth() {
  const stored = localStorage.getItem(AUTH_KEY)
    || LEGACY_AUTH_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
  if (!stored) {
    return defaultAuthState;
  }

  try {
    const parsed = JSON.parse(stored);
    return normalizeAuthState(parsed);
  } catch {
    return defaultAuthState;
  }
}

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState(getInitialAuth);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const markWelcomePrompt = () => {
    try {
      sessionStorage.setItem(WELCOME_MODAL_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors so auth flow is never blocked.
    }
  };

  const syncAuth = (nextState) => {
    const normalized = normalizeAuthState(nextState);
    setAuthState(normalized);
    localStorage.setItem(AUTH_KEY, JSON.stringify(normalized));
    LEGACY_AUTH_KEYS.forEach((key) => localStorage.removeItem(key));
  };

  const login = async ({ email, password, organizationId }) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const payload = {
        email,
        password,
        ...(organizationId ? { organization_id: organizationId } : {}),
      };
      const tokenPayload = await apiRequest('/users/login', {
        method: 'POST',
        body: payload,
      });

      const me = await apiRequest('/users/me', {
        token: tokenPayload.access_token,
      });
      const user = normalizeUser(me);
      const nextState = {
        isAuthenticated: true,
        token: tokenPayload.access_token,
        user,
        organization: {
          id: me.organization_id,
          name:
            authState.organization?.id === me.organization_id
              ? authState.organization.name
              : 'KlyroCRM Workspace',
          adminName: user.name,
          adminEmail: user.email,
          plan: authState.organization?.plan || 'Free',
        },
        preferences: {
          dailyDigestEmail: authState.preferences?.dailyDigestEmail ?? true,
        },
      };
      syncAuth(nextState);
      markWelcomePrompt();
      return nextState;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to sign in';
      setAuthError(message);
      throw error;
    } finally {
      setAuthLoading(false);
    }
  };

  const register = async ({ organizationName, adminName, adminEmail, password }) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const response = await apiRequest('/users/register', {
        method: 'POST',
        body: {
          organization_name: organizationName,
          admin_name: adminName,
          admin_email: adminEmail,
          password,
        },
      });

      const user = normalizeUser(response.user);
      const nextState = {
        isAuthenticated: true,
        token: response.access_token,
        user,
        organization: {
          id: response.organization.id,
          name: response.organization.name,
          adminName,
          adminEmail,
          plan: response.organization.plan || 'Free',
        },
        preferences: {
          dailyDigestEmail: true,
        },
      };
      syncAuth(nextState);
      markWelcomePrompt();
      return nextState;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create workspace';
      setAuthError(message);
      throw error;
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = () => {
    setAuthError('');
    try {
      sessionStorage.removeItem(WELCOME_MODAL_SESSION_KEY);
    } catch {
      // Ignore storage errors so logout still succeeds.
    }
    syncAuth(defaultAuthState);
  };

  const upgradePlan = () => {
    if (!authState.organization) {
      return;
    }

    const nextState = {
      ...authState,
      organization: {
        ...authState.organization,
        plan: 'Premium',
      },
    };

    syncAuth(nextState);
  };

  const toggleDailyDigest = () => {
    const nextState = {
      ...authState,
      preferences: {
        ...authState.preferences,
        dailyDigestEmail: !authState.preferences?.dailyDigestEmail,
      },
    };

    syncAuth(nextState);
  };

  const value = useMemo(
    () => ({
      ...authState,
      authLoading,
      authError,
      login,
      register,
      logout,
      upgradePlan,
      toggleDailyDigest,
      markWelcomePrompt,
      syncAuth,
      clearAuthError: () => setAuthError(''),
    }),
    [authState, authLoading, authError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
