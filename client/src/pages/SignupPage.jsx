// S1 — Sign up as Participant or Sponsor (FR-UM-01..03, BR-15). On success the
// user is logged in straight away.
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { authApi, HOME_BY_ROLE } from '../api/usersApi';
import { AuthShell } from '../components/AuthShell';
import { ErrorAlert, TextField } from '../components/ui';

const STEPS = [
  ['Create your account.', 'You can log in straight away.'],
  ['Pick your events or package.', 'Your seat or slot is held while you pay.'],
  ['Upload your payment proof.', 'The organizer confirms it.'],
];

function SignupBrand() {
  return (
    <>
      <div className="pitch">
        <p className="eyebrow">Events · Competitions · Workshops</p>
        <h2>
          Join <span className="grad-text">Eventide.</span>
        </h2>
        <p className="lead">Sign up as a participant to enter hackathons, coding contests and the rest of NASCON, or as a sponsor to back them.</p>
      </div>
      <ol className="steps" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {STEPS.map(([title, text], i) => (
          <li key={title} className="step">
            <span className="step-num" aria-hidden="true">
              {i + 1}
            </span>
            <p>
              <strong>{title}</strong> {text}
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}

const EMPTY = { fullName: '', email: '', password: '', gender: '', university: '', phone: '', companyName: '' };

// Only the fields the chosen role uses are sent; an empty optional phone is left out.
function payloadFor(role, form) {
  const base = { role, fullName: form.fullName, email: form.email, password: form.password };
  if (role === 'participant') {
    return { ...base, gender: form.gender || undefined, university: form.university, phone: form.phone };
  }
  return { ...base, companyName: form.companyName, phone: form.phone || undefined };
}

export function SignupPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('participant');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const fieldErrors = error?.fieldErrors ?? {};
  const bannerError = error && Object.keys(fieldErrors).length === 0 ? error : null;
  const isParticipant = role === 'participant';

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authApi.signUp(payloadFor(role, form));
      const created = await login(form.email, form.password);
      navigate(HOME_BY_ROLE[created.role], { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <AuthShell active="signup" brand={<SignupBrand />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1>Create your account</h1>
        <p style={{ color: 'var(--muted)' }}>Organizer and judge accounts are created by the admin.</p>
      </div>

      <ErrorAlert error={bannerError} />

      <form className="stack" onSubmit={handleSubmit} noValidate>
        <fieldset className="fieldset">
          <legend>I am signing up as</legend>
          <div className="grid-2">
            <label className={`role-card${isParticipant ? ' selected' : ''}`}>
              <input type="radio" name="role" value="participant" checked={isParticipant} onChange={() => setRole('participant')} />
              <span>
                <strong>Participant</strong>
                Enter events and competitions
              </span>
            </label>
            <label className={`role-card${!isParticipant ? ' selected' : ''}`}>
              <input type="radio" name="role" value="sponsor" checked={!isParticipant} onChange={() => setRole('sponsor')} />
              <span>
                <strong>Sponsor</strong>
                Buy a sponsorship package
              </span>
            </label>
          </div>
        </fieldset>

        <TextField label="Full name" autoComplete="name" value={form.fullName} onChange={update('fullName')} error={fieldErrors.fullName} />

        {!isParticipant && (
          <TextField
            label="Company name"
            autoComplete="organization"
            value={form.companyName}
            onChange={update('companyName')}
            error={fieldErrors.companyName}
          />
        )}

        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@university.edu.pk"
          value={form.email}
          onChange={update('email')}
          error={fieldErrors.email}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={update('password')}
          error={fieldErrors.password}
          hint="At least 8 characters, with a letter and a digit."
        />

        {isParticipant ? (
          <>
            <fieldset className="fieldset" aria-describedby="gender-hint">
              <legend>Gender</legend>
              <div className="radio-row">
                {['male', 'female'].map((g) => (
                  <label key={g} className="radio">
                    <input type="radio" name="gender" value={g} checked={form.gender === g} onChange={update('gender')} />
                    {g === 'male' ? 'Male' : 'Female'}
                  </label>
                ))}
              </div>
              {fieldErrors.gender && <p className="field-error">{fieldErrors.gender}</p>}
              <p id="gender-hint" className="field-hint">
                Used only to allocate accommodation rooms.
              </p>
            </fieldset>
            <div className="grid-2">
              <TextField label="University" value={form.university} onChange={update('university')} error={fieldErrors.university} />
              <TextField
                label="Phone"
                type="tel"
                autoComplete="tel"
                placeholder="0300-1234567"
                value={form.phone}
                onChange={update('phone')}
                error={fieldErrors.phone}
              />
            </div>
          </>
        ) : (
          <TextField
            label="Phone"
            optional
            type="tel"
            autoComplete="tel"
            placeholder="0300-1234567"
            value={form.phone}
            onChange={update('phone')}
            error={fieldErrors.phone}
          />
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ marginTop: 6 }}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p style={{ fontSize: 14, color: 'var(--muted)' }}>
        Already have an account?{' '}
        <Link to="/login" style={{ fontWeight: 600 }}>
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
