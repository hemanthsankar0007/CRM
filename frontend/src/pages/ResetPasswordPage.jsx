import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../utils/api';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = useMemo(() => searchParams.get('token') || '', [searchParams]);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!token) {
      setError('Reset token is missing. Please use the link from your email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await apiRequest('/users/reset-password', {
        method: 'POST',
        body: {
          token,
          password,
        },
      });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-login-panel route-fade">
      <h2 className="text-[2rem] font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>
        Reset password
      </h2>
      <p className="mt-2 text-sm" style={{ color: 'var(--ink-muted)' }}>
        Enter your new password below.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-5" noValidate>
        <div>
          <label className="auth-form-label">New password</label>
          <input
            type="password"
            className="field"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            required
          />
        </div>

        <div>
          <label className="auth-form-label">Confirm password</label>
          <input
            type="password"
            className="field"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            minLength={8}
            required
          />
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-300/40 bg-rose-50/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}

        {success ? (
          <p className="rounded-xl border border-emerald-200/50 bg-emerald-50/10 px-3 py-2 text-sm text-emerald-200">
            Password reset successful. Redirecting to login...
          </p>
        ) : null}

        <button type="submit" className="btn-primary auth-login-cta w-full" disabled={loading || success}>
          {loading ? 'Updating...' : 'Update password'}
        </button>
      </form>

      <div className="mt-4 text-sm">
        <Link to="/login" className="font-semibold" style={{ color: 'var(--accent)' }}>
          Back to login
        </Link>
      </div>
    </div>
  );
}
