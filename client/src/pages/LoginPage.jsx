// S1 — Log in (FR-UM-04, FR-UM-05, UC-02).
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../api/usersApi';
import { AuthShell } from '../components/AuthShell';
import { ErrorAlert, TextField } from '../components/ui';
import { Icon } from '../components/icons';

function LoginBrand() {
  return (
    <>
      <div className="pitch">
        <p className="eyebrow">Events · Competitions · Workshops</p>
        <h2>
          Hack, code and compete. <span className="grad-text">All in one place.</span>
        </h2>
        <p className="lead">
          Register your team for hackathons, speed programming and every other event on Eventide, pay your fee, chat with
          your event and watch the leaderboard update live.
        </p>
      </div>
      <div className="auth-showcase" aria-hidden="true">
        <div className="showcase-card showcase-a">
          <span className="showcase-tag">Hackathon</span>
          <strong>Campus Hackathon</strong>
          <span>24 hours · Teams of 4</span>
        </div>
        <div className="showcase-card showcase-b">
          <span className="showcase-tag tag-cyan">Live</span>
          <strong>Speed Programming</strong>
          <span>Round 2 leaderboard</span>
        </div>
      </div>
      <ul className="brand-list">
        <li>
          <Icon name="calendar" />
          Events, venues and schedules
        </li>
        <li>
          <Icon name="trophy" />
          Live scores and leaderboards
        </li>
        <li>
          <Icon name="chat" />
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
        <p>Organizer and judge accounts are created by the admin.</p>
      </div>
    </AuthShell>
  );
}
