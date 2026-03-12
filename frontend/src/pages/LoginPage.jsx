import { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import klyroHomeBackground from '../../assets/klyrohome.jpg';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import { normalizeUser } from '../utils/entityMappers';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

const GoogleSVG = () => (
  <svg className="kl-login-google-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

// Shown when VITE_GOOGLE_CLIENT_ID is not configured — still clickable, shows a notice
function GooglePlaceholderButton({ onNotice }) {
  return (
    <button type="button" className="kl-login-google" onClick={onNotice}>
      <GoogleSVG />
      Continue with Google
    </button>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const {
    login,
    register,
    authLoading,
    authError,
    clearAuthError,
    syncAuth,
    markWelcomePrompt,
  } = useAuth();

  // Which panel is shown: 'login' | 'signup' | 'forgot'
  const [view, setView] = useState('login');

  // Login state
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  // Signup state
  const [signupForm, setSignupForm] = useState({ name: '', organizationName: '', email: '', password: '' });
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [signupError, setSignupError] = useState('');

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);

  // Google state
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');

  const switchView = (v) => {
    clearAuthError();
    setGoogleError('');
    setGoogleLoading(false);
    setSignupError('');
    setForgotSent(false);
    setView(v);
  };

  const onLoginSubmit = async (e) => {
    e.preventDefault();
    clearAuthError();
    setGoogleError('');
    // Never let a stuck Google auth request block manual login.
    setGoogleLoading(false);
    try {
      await login(loginForm);
      navigate('/dashboard');
    } catch { /* authError set in context */ }
  };

  const onSignupSubmit = async (e) => {
    e.preventDefault();
    clearAuthError();
    setSignupError('');
    try {
      await register({
        adminName: signupForm.name,
        organizationName: signupForm.organizationName,
        adminEmail: signupForm.email,
        password: signupForm.password,
      });
      navigate('/dashboard');
    } catch (err) {
      setSignupError(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  const onForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotLoading(true);
    try {
      await apiRequest('/users/forgot-password', { method: 'POST', body: { email: forgotEmail } });
    } catch { /* always show success to avoid email enumeration */ }
    setForgotLoading(false);
    setForgotSent(true);
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setGoogleLoading(true);
    setGoogleError('');
    clearAuthError();
    try {
      if (!credentialResponse?.credential) {
        throw new Error('Google did not return a valid credential.');
      }

      const result = await apiRequest('/users/google-signin', {
        method: 'POST',
        body: { id_token: credentialResponse.credential },
      });
      const me = await apiRequest('/users/me', { token: result.access_token });
      const user = normalizeUser(me);
      syncAuth({
        isAuthenticated: true,
        token: result.access_token,
        user,
        organization: {
          id: me.organization_id,
          name: 'KlyroCRM Workspace',
          adminName: user.name,
          adminEmail: user.email,
          plan: 'Free',
        },
        preferences: { dailyDigestEmail: true },
      });
      markWelcomePrompt();
      navigate('/dashboard');
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleNotConfigured = () => {
    setGoogleError('Google sign-in is not yet configured. Please sign in with your email and password.');
  };

  const anyLoading = authLoading || googleLoading;
  const loginError = authError || googleError;

  const GoogleRow = ({ disabled }) => (
    <>
      <div className="kl-login-divider"><span>or</span></div>
      {GOOGLE_CLIENT_ID ? (
        disabled ? (
          <button type="button" className="kl-login-google" disabled>
            <GoogleSVG />
            Connecting…
          </button>
        ) : (
          <div className="kl-login-google-wrap">
            <GoogleLogin
              onSuccess={handleGoogleSuccess}
              onError={() => setGoogleError('Google sign-in was cancelled or failed')}
              theme="outline"
              size="large"
              text="continue_with"
              shape="pill"
              width="320"
            />
          </div>
        )
      ) : (
        <GooglePlaceholderButton onNotice={handleGoogleNotConfigured} />
      )}
    </>
  );

  return (
    <div className="kl-login-screen" style={{ backgroundImage: `url(${klyroHomeBackground})` }}>
      <div className="kl-login-vignette" aria-hidden="true" />

      {/* Brand — top-left, clicks to home page */}
      <div className="kl-login-brand-block">
        <button type="button" className="kl-login-topleft" onClick={() => navigate('/')} aria-label="Go to Klyro home">
          <span className="kl-login-topleft-k">K</span>lyro<span className="kl-login-brand-dot">.</span>
        </button>
        <p className="kl-login-brand-tagline">Sales, Simplified</p>
      </div>

      <aside className="kl-login-panel">
        <div className="kl-login-shell">

          {/* ── LOGIN ── */}
          {view === 'login' && (
            <>
              <div className="kl-login-panel-heading">
                <h2 className="kl-login-panel-title">Log in to Klyro</h2>
              </div>

              <form onSubmit={onLoginSubmit} className="kl-login-form" noValidate>
                <label htmlFor="kl-email" className="kl-login-label">Email</label>
                <input
                  id="kl-email" type="email" className="kl-login-input"
                  value={loginForm.email} placeholder="name@company.in"
                  onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                  required autoComplete="username"
                />

                <label htmlFor="kl-password" className="kl-login-label">Password</label>
                <div className="kl-login-input-wrap">
                  <input
                    id="kl-password" type={showPassword ? 'text' : 'password'}
                    className="kl-login-input kl-login-input--pw"
                    value={loginForm.password} placeholder="••••••••••••"
                    onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
                    required autoComplete="current-password"
                  />
                  <button type="button" className="kl-login-eye" onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'} tabIndex={-1}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {loginError && <p className="kl-login-error" role="alert">{loginError}</p>}

                <button type="submit" className="kl-login-submit" disabled={authLoading}>
                  {authLoading ? 'Signing in…' : 'Login'}
                </button>

                <div className="kl-login-links">
                  <button type="button" className="kl-login-link-muted" onClick={() => switchView('forgot')}>
                    Forgot password?
                  </button>
                  <button type="button" className="kl-login-link-strong" onClick={() => switchView('signup')}>
                    Sign up
                  </button>
                </div>
              </form>

              <GoogleRow disabled={anyLoading} />
            </>
          )}

          {/* ── SIGN UP ── */}
          {view === 'signup' && (
            <>
              <div className="kl-login-panel-heading">
                <h2 className="kl-login-panel-title">Create your workspace</h2>
              </div>

              <form onSubmit={onSignupSubmit} className="kl-login-form" noValidate>
                <label htmlFor="kl-su-name" className="kl-login-label">Your Name</label>
                <input
                  id="kl-su-name" type="text" className="kl-login-input"
                  value={signupForm.name} placeholder="Arjun Sharma"
                  onChange={(e) => setSignupForm((p) => ({ ...p, name: e.target.value }))}
                  required autoComplete="name"
                />

                <label htmlFor="kl-su-org" className="kl-login-label">Organisation</label>
                <input
                  id="kl-su-org" type="text" className="kl-login-input"
                  value={signupForm.organizationName} placeholder="Acme Corp"
                  onChange={(e) => setSignupForm((p) => ({ ...p, organizationName: e.target.value }))}
                  required
                />

                <label htmlFor="kl-su-email" className="kl-login-label">Work Email</label>
                <input
                  id="kl-su-email" type="email" className="kl-login-input"
                  value={signupForm.email} placeholder="you@company.in"
                  onChange={(e) => setSignupForm((p) => ({ ...p, email: e.target.value }))}
                  required autoComplete="email"
                />

                <label htmlFor="kl-su-pw" className="kl-login-label">Password</label>
                <div className="kl-login-input-wrap">
                  <input
                    id="kl-su-pw" type={showSignupPw ? 'text' : 'password'}
                    className="kl-login-input kl-login-input--pw"
                    value={signupForm.password} placeholder="At least 8 characters"
                    onChange={(e) => setSignupForm((p) => ({ ...p, password: e.target.value }))}
                    required minLength={8} autoComplete="new-password"
                  />
                  <button type="button" className="kl-login-eye" onClick={() => setShowSignupPw((v) => !v)}
                    aria-label={showSignupPw ? 'Hide password' : 'Show password'} tabIndex={-1}>
                    {showSignupPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {(signupError || authError) && (
                  <p className="kl-login-error" role="alert">{signupError || authError}</p>
                )}

                <button type="submit" className="kl-login-submit" disabled={authLoading}>
                  {authLoading ? 'Creating workspace…' : 'Get started'}
                </button>

                <div className="kl-login-links" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className="kl-login-link-muted" onClick={() => switchView('login')}>
                    Already have an account?&nbsp;<span className="kl-login-link-strong">Log in</span>
                  </button>
                </div>
              </form>

              <GoogleRow disabled={authLoading} />
            </>
          )}

          {/* ── FORGOT PASSWORD ── */}
          {view === 'forgot' && (
            <>
              <div className="kl-login-panel-heading">
                <h2 className="kl-login-panel-title">Reset your password</h2>
              </div>

              {forgotSent ? (
                <div className="kl-login-forgot-success">
                  <p>
                    If an account exists for <strong>{forgotEmail}</strong>, a reset link has been sent to your inbox.
                    Check your spam folder if you don't see it shortly.
                  </p>
                  <button type="button" className="kl-login-submit" style={{ marginTop: 24 }} onClick={() => switchView('login')}>
                    Back to login
                  </button>
                </div>
              ) : (
                <form onSubmit={onForgotSubmit} className="kl-login-form" noValidate>
                  <label htmlFor="kl-fp-email" className="kl-login-label">Email address</label>
                  <input
                    id="kl-fp-email" type="email" className="kl-login-input"
                    value={forgotEmail} placeholder="name@company.in"
                    onChange={(e) => setForgotEmail(e.target.value)}
                    required autoComplete="email"
                  />

                  <button type="submit" className="kl-login-submit" style={{ marginTop: 8 }} disabled={forgotLoading}>
                    {forgotLoading ? 'Sending…' : 'Send reset link'}
                  </button>

                  <div className="kl-login-links">
                    <button type="button" className="kl-login-link-muted" onClick={() => switchView('login')}>
                      ← Back to login
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

        </div>
      </aside>
    </div>
  );
}
