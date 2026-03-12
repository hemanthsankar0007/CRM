import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../utils/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/users/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-login-panel route-fade">
      <h2 className="text-[2rem] font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>
        Forgot password
      </h2>
      <p className="mt-2 text-sm" style={{ color: 'var(--ink-muted)' }}>
        We will send a reset link to your email.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-5">
        <div>
          <label className="auth-form-label">Email</label>
          <input
            type="email"
            className="field"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-300/40 bg-rose-50/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}

        <button type="submit" className="btn-primary auth-login-cta w-full" disabled={loading}>
          {loading ? 'Sending...' : 'Send Reset Link'}
        </button>
      </form>

      {submitted ? (
        <p className="mt-4 rounded-xl border border-emerald-200/50 bg-emerald-50/10 px-3 py-2 text-sm text-emerald-200">
          Reset instructions sent to {email}.
        </p>
      ) : null}

      <div className="mt-4 text-sm">
        <Link to="/login" className="font-semibold" style={{ color: 'var(--accent)' }}>
          Back to login
        </Link>
      </div>
    </div>
  );
}

