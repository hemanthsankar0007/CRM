import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import Card from '../components/Card';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { apiRequest } from '../utils/api';

export default function SettingsPage() {
  usePageTitle('Settings');
  const { organization, user, preferences, upgradePlan, toggleDailyDigest, logout, token } = useAuth();
  const { oauthStatus, disconnectOAuth, refreshOAuthStatus } = useData();

  // Handle redirect back from OAuth provider
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const oauthParam = searchParams.get('oauth');
    const statusParam = searchParams.get('status');
    if (oauthParam && statusParam) {
      if (statusParam === 'connected') {
        refreshOAuthStatus();
      }
      // Clear the query params so they don't persist on refresh
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, refreshOAuthStatus]);

  const handleConnectGoogle = async () => {
    try {
      const data = await apiRequest('/oauth/google/connect', { token });
      window.location.href = data.redirect_url;
    } catch (err) {
      alert(err?.message || 'Could not start Google OAuth. Check that GOOGLE_CLIENT_ID is configured on the server.');
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <h2 className="text-lg font-bold text-slate-900">Organization Info</h2>
        <div className="mt-4 space-y-3 text-sm">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Organization Name</p>
            <p className="mt-1 font-semibold text-slate-800">{organization?.name || 'KlyroCRM Labs'}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Admin</p>
            <p className="mt-1 font-semibold text-slate-800">{organization?.adminName || user?.name}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Admin Email</p>
            <p className="mt-1 font-semibold text-slate-800">{organization?.adminEmail || user?.email}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Workspace ID</p>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-800">
              {organization?.id || 'Not available'}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-bold text-slate-900">Plan Info</h2>
        <p className="mt-2 text-sm text-slate-500">
          Current plan: <span className="font-bold text-slate-800">{organization?.plan || 'Free'}</span>
        </p>

        <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50 p-4">
          <p className="text-sm font-semibold text-sky-800">Premium unlocks recurring task automation.</p>
          <p className="mt-1 text-xs text-sky-700">Automate daily, weekly, and monthly follow-up workflows.</p>
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">Enable Daily Summary Email</p>
              <p className="text-xs text-slate-500">Founder daily digest (UI only)</p>
            </div>

            <button
              type="button"
              onClick={toggleDailyDigest}
              className={`relative h-7 w-12 rounded-full transition ${
                preferences?.dailyDigestEmail ? 'bg-sky-600' : 'bg-slate-300'
              }`}
              aria-label="Toggle daily digest"
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                  preferences?.dailyDigestEmail ? 'left-6' : 'left-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn-primary"
            onClick={upgradePlan}
            disabled={organization?.plan === 'Premium'}
          >
            {organization?.plan === 'Premium' ? 'Premium Active' : 'Upgrade to Premium'}
          </button>

          <button type="button" className="btn-secondary" onClick={logout}>
            Sign Out
          </button>
        </div>
      </Card>

      <Card className="lg:col-span-2">
        <h2 className="text-lg font-bold text-slate-900">Email Providers</h2>
        <p className="mt-1 text-sm text-slate-500">
          Connect Gmail to send customer emails from your own inbox. System notifications always go via SES.
        </p>

        <div className="mt-4 space-y-3">
          {/* Google */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-lg font-bold text-red-500">G</div>
              <div>
                <p className="text-sm font-semibold text-slate-800">Gmail</p>
                {oauthStatus?.google?.connected ? (
                  <p className="text-xs text-emerald-600">Connected as {oauthStatus.google.email}</p>
                ) : (
                  <p className="text-xs text-slate-400">Not connected</p>
                )}
              </div>
            </div>
            {oauthStatus?.google?.connected ? (
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => disconnectOAuth('google')}
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary px-3 py-1.5 text-xs"
                onClick={handleConnectGoogle}
              >
                Connect Gmail
              </button>
            )}
          </div>


        </div>
      </Card>
    </div>
  );
}
