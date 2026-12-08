// S1 — Log in (FR-UM-04, FR-UM-05, UC-02).
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../api/usersApi';
import { AuthShell } from '../components/AuthShell';
import { ErrorAlert, TextField } from '../components/ui';

function LoginBrand() {
  return (
    <>
      <div className="pitch">
        <p className="eyebrow">NASCON 2027 · Bahria University</p>
        <h2>Every event of the convention, in one place.</h2>
        <p className="lead">
          Register for competitions, pay and track your entries, talk to your event&apos;s teams and judges, and
          follow the leaderboards as rounds are scored.
        </p>
      </div>
      <ul className="brand-list">
        <li>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <rect x="3" y="4" width="14" height="13" rx="2" stroke="#E0A23B" strokeWidth="1.8" />
            <path d="M3 8h14M7 2v4M13 2v4" stroke="#E0A23B" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          Events, venues and schedules
        </li>
        <li>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M4 16V9M10 16V4M16 16v-5" stroke="#E0A23B" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          Live scores and leaderboards
        </li>
        <li>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M3 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8l-4 3v-3.5A2 2 0 0 1 3 12V5Z"
              stroke="#E0A23B"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          Chat for every event
        </li>
      </ul>
    </>
  );
}

export function LoginPage() {
  const { login, user, sessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const fieldErrors = error?.fieldErrors ?? {};

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const loggedIn = await login(form.email, form.password);
      navigate(location.state?.from ?? HOME_BY_ROLE[loggedIn.role], { replace: true });
    } catch (err) {
      setError(err);
      setForm((f) => ({ ...f, password: '' }));
      setBusy(false);
    }
  }

  const bannerError = error && Object.keys(fieldErrors).length === 0 ? error : null;

  return (
    <AuthShell active="login" brand={<LoginBrand />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1>Welcome back</h1>
        <p style={{ color: 'var(--muted)' }}>Log in with the e-mail address you signed up with.</p>
      </div>

      {sessionMessage && !error && (
        <div role="status" className="alert alert-info">
          {sessionMessage}
        </div>
      )}
      <ErrorAlert error={bannerError} />

      <form className="stack" onSubmit={handleSubmit} noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@university.edu.pk"
          value={form.email}
          onChange={update('email')}
          error={fieldErrors.email}
          required
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={update('password')}
          error={fieldErrors.password}
          required
        />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ marginTop: 6 }}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, color: 'var(--muted)' }}>
        <p>
          New to Eventide?{' '}
          <Link to="/signup" style={{ fontWeight: 600 }}>
            Create an account
          </Link>
        </p>
        <p>Organizer and judge accounts are created by the convention admin.</p>
      </div>
    </AuthShell>
  );
}
