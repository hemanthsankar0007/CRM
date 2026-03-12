import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { register, authLoading, authError, clearAuthError } = useAuth();
  const [form, setForm] = useState({
    adminName: '',
    adminEmail: '',
    password: '',
    organizationName: '',
  });

  const onSubmit = async (event) => {
    event.preventDefault();
    clearAuthError();
    try {
      await register(form);
      navigate('/dashboard');
    } catch {
      // authError state is set in AuthContext
    }
  };

  const field = (key) => ({
    value: form[key],
    onChange: (event) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  return (
    <div className="auth-login-panel route-fade">
      <span
        className="mb-4 inline-flex rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide"
        style={{ background: 'var(--bg-soft)', color: 'var(--accent)', border: '1px solid var(--card-border)' }}
      >
        Launch Faster
      </span>
      <div className="mb-8">
        <h2 className="text-[2rem] font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>
          Create your workspace
        </h2>
        <p className="mt-1.5 text-[15px]" style={{ color: 'var(--ink-muted)' }}>
          Set up in under a minute and start closing with clarity.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        <div>
          <label
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--ink-muted)' }}
          >
            Your Name
          </label>
          <input type="text" className="field" placeholder="Aarav Menon" {...field('adminName')} required />
        </div>

        <div>
          <label
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--ink-muted)' }}
          >
            Work Email
          </label>
          <input type="email" className="field" placeholder="you@company.com" {...field('adminEmail')} required />
        </div>

        <div>
          <label
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--ink-muted)' }}
          >
            Password
          </label>
          <input
            type="password"
            className="field"
            placeholder="At least 8 characters"
            {...field('password')}
            required
            minLength={8}
          />
        </div>

        <div>
          <label
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--ink-muted)' }}
          >
            Company Name
          </label>
          <input type="text" className="field" placeholder="KlyroCRM Labs" {...field('organizationName')} required />
        </div>

        {authError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {authError}
          </p>
        )}

        <button type="submit" className="btn-primary w-full py-4 text-[15px]" disabled={authLoading}>
          {authLoading ? 'Creating workspace...' : 'Create Workspace'}
        </button>

        <p className="text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
          Start free. No credit card required.
        </p>
      </form>

      <p className="mt-7 text-center text-sm" style={{ color: 'color-mix(in oklab, var(--ink-muted) 90%, transparent)' }}>
        Already have a workspace?{' '}
        <Link to="/login" className="font-semibold" style={{ color: 'var(--accent)' }}>
          Sign in
        </Link>
      </p>
    </div>
  );
}
