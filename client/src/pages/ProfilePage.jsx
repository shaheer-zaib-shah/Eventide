// My profile + change password (FR-UM-08). Each role edits only its own
// fields; e-mail, role and gender are shown but fixed.
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usersApi } from '../api/usersApi';
import { Avatar, ErrorAlert, SavedNote, TextField, formatDate } from '../components/ui';

const ROLE_LABEL = { admin: 'Admin', organizer: 'Organizer', participant: 'Participant', judge: 'Judge', sponsor: 'Sponsor' };

const ROLE_FIELDS = {
  participant: ['fullName', 'university', 'phone'],
  sponsor: ['fullName', 'companyName', 'phone'],
  organizer: ['fullName', 'phone'],
  judge: ['fullName', 'phone'],
  admin: ['fullName', 'phone'],
};
const LABELS = { fullName: 'Full name', university: 'University', companyName: 'Company name', phone: 'Phone' };
const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '—');

function DetailsForm({ user, onSaved }) {
  const fields = ROLE_FIELDS[user.role];
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f, user[f] ?? ''])));
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};

  async function handleSubmit(e) {
    e.preventDefault();
    // Send only what changed; an emptied optional phone is not sent.
    const changes = Object.fromEntries(
      fields.filter((f) => form[f].trim() !== (user[f] ?? '') && form[f].trim() !== '').map((f) => [f, form[f]])
    );
    if (Object.keys(changes).length === 0) {
      setSaved(true);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await usersApi.updateMe(changes);
      await onSaved();
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const input = (field) => (
    <TextField
      key={field}
      label={LABELS[field]}
      type={field === 'phone' ? 'tel' : 'text'}
      value={form[field]}
      onChange={(e) => {
        setSaved(false);
        setForm((f) => ({ ...f, [field]: e.target.value }));
      }}
      error={fieldErrors[field]}
    />
  );

  return (
    <form className="stack" onSubmit={handleSubmit} noValidate>
      {Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
      {input('fullName')}
      <div className="grid-2">{fields.slice(1).map(input)}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        {saved && <SavedNote>Profile saved</SavedNote>}
      </div>
    </form>
  );
}

function PasswordForm() {
  const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const fieldErrors = { ...(error?.fieldErrors ?? {}) };

  async function handleSubmit(e) {
    e.preventDefault();
    setSaved(false);
    if (form.newPassword !== form.repeat) {
      setError({ message: 'The new passwords do not match.', fieldErrors: { repeat: 'The new passwords do not match.' } });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await usersApi.changePassword(form.currentPassword, form.newPassword);
      setForm(EMPTY);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  return (
    <form className="stack" onSubmit={handleSubmit} noValidate>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        value={form.currentPassword}
        onChange={update('currentPassword')}
        error={fieldErrors.currentPassword}
      />
      <div className="grid-2">
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={form.newPassword}
          onChange={update('newPassword')}
          error={fieldErrors.newPassword}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={form.repeat}
          onChange={update('repeat')}
          error={fieldErrors.repeat}
        />
      </div>
      <p className="field-hint" style={{ marginTop: -6 }}>
        At least 8 characters, with a letter and a digit.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <button type="submit" className="btn btn-outline" disabled={busy}>
          {busy ? 'Changing…' : 'Change password'}
        </button>
        {saved && <SavedNote>Password changed</SavedNote>}
      </div>
    </form>
  );
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>My profile</h1>
          <p className="page-sub">Keep your contact details current so organizers can reach you.</p>
        </div>
      </div>

      <section className="profile-hero glass" aria-label="Account">
        <Avatar name={user.fullName} size={72} />
        <div>
          <p className="profile-name">{user.fullName}</p>
          <p className="profile-meta">
            <span className="user-role" aria-hidden="true">
              {ROLE_LABEL[user.role] ?? user.role}
            </span>
            {user.createdAt && <span>Member since {formatDate(user.createdAt)}</span>}
          </p>
        </div>
      </section>

      <section className="card" aria-labelledby="details-h">
        <h2 id="details-h">Your details</h2>
        <dl className="facts">
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{capitalise(user.role)}</dd>
          </div>
          <div>
            <dt>Gender</dt>
            <dd>{capitalise(user.gender)}</dd>
          </div>
        </dl>
        <p className="field-hint" style={{ marginTop: -8 }}>
          Email, role and gender can&apos;t be changed here. Ask the admin if one is wrong.
        </p>
        <DetailsForm user={user} onSaved={refreshUser} />
      </section>

      <section className="card" aria-labelledby="pw-h">
        <h2 id="pw-h">Change password</h2>
        <PasswordForm />
      </section>
    </>
  );
}
