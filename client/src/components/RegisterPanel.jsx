// S4 "Register" box for a participant (FR-REG-01..05, FR-REG-09): one click
// for an individual event, team name + member e-mails for a team event. Shows
// the participant's own registration once there is one.
import { useState } from 'react';
import { Link } from 'react-router';
import { registrationsApi } from '../api/eventsApi';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from './ui';
import {
  REGISTRATION_STATUS,
  formatMoment,
  isActiveRegistration,
  memberNames,
  money,
  placesText,
  plainMessage,
  registrationText,
  timeLeft,
} from '../lib/eventFormat';

function Done({ registration, warning, fresh }) {
  const pending = registration.status === 'pending_payment';
  const name = registration.kind === 'team' ? registration.team.name : 'You';
  return (
    <>
      <div className="done-head">
        <svg width="22" height="22" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M4 9.5l3 3 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2 id="reg-h">{fresh ? `${name} ${registration.kind === 'team' ? 'is' : 'are'} registered` : 'You are registered'}</h2>
      </div>
      {registration.kind === 'team' && <p className="field-hint">{memberNames(registration)}</p>}
      {pending ? (
        <div className="check check-warn" role="status">
          <span>
            <strong>Pending payment.</strong> Your place is held until <strong>{formatMoment(registration.holdExpiresAt)}</strong> (
            {timeLeft(registration.holdExpiresAt)} left). Pay {money(registration.event.fee)} before then or the place is released.
          </span>
        </div>
      ) : (
        <div className="check check-ok" role="status">
          <strong>{REGISTRATION_STATUS[registration.status]}</strong>
          {registration.event.fee > 0 ? 'Your payment is verified.' : 'This event is free, so your place is confirmed.'}
        </div>
      )}
      {warning && (
        <div role="alert" className="alert alert-error">
          <span>
            <strong>Heads up:</strong> {warning}
          </span>
        </div>
      )}
      {pending && (
        <Link to={`/payments/registrations/${registration.id}`} className="btn btn-amber">
          Pay now
        </Link>
      )}
      <Link to="/participant/registrations" style={{ textAlign: 'center', fontSize: 14, fontWeight: 600 }}>
        See it in My registrations
      </Link>
    </>
  );
}

function TeamFields({ event, form, setForm, fieldErrors }) {
  const size = 1 + form.emails.filter((e) => e.trim()).length;
  const ok = size >= event.minTeamSize && size <= event.maxTeamSize;
  const range = event.minTeamSize === event.maxTeamSize ? `${event.minTeamSize}` : `${event.minTeamSize}–${event.maxTeamSize}`;
  const note = ok ? `Within ${range}` : size < event.minTeamSize ? `Add ${event.minTeamSize - size} more` : `${size - event.maxTeamSize} too many`;
  const setEmail = (i) => (e) => setForm((f) => ({ ...f, emails: f.emails.map((v, j) => (j === i ? e.target.value : v)) }));
  const { user } = useAuth();

  return (
    <>
      <div className="field">
        <label htmlFor="team-name" className="field-label">
          Team name
        </label>
        <input
          id="team-name"
          className="input"
          value={form.teamName}
          onChange={(e) => setForm((f) => ({ ...f, teamName: e.target.value }))}
          aria-invalid={fieldErrors.teamName ? 'true' : undefined}
          aria-describedby={fieldErrors.teamName ? 'team-name-error' : undefined}
        />
        {fieldErrors.teamName && (
          <p id="team-name-error" className="field-error">
            {plainMessage(fieldErrors.teamName)}
          </p>
        )}
      </div>
      <fieldset className="fieldset" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <legend>Team members</legend>
        <div className="leader-row">
          <span className="round-num">{user.fullName.charAt(0)}</span>
          <span>
            <strong>{user.fullName}</strong> (you) · leader
          </span>
        </div>
        {form.emails.map((email, i) => {
          const error = fieldErrors[`member.${i}`];
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <label htmlFor={`member-${i}`} className="visually-hidden">
                  Member {i + 1} e-mail
                </label>
                <input
                  id={`member-${i}`}
                  type="email"
                  className="input"
                  style={{ height: 44 }}
                  placeholder="teammate@university.edu.pk"
                  value={email}
                  onChange={setEmail(i)}
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? `member-${i}-error` : undefined}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove member ${i + 1}`}
                  onClick={() => setForm((f) => ({ ...f, emails: f.emails.filter((_, j) => j !== i) }))}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              {error && (
                <p id={`member-${i}-error`} className="field-error">
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {fieldErrors.members && <p className="field-error">{fieldErrors.members}</p>}
        {form.emails.length < event.maxTeamSize - 1 && (
          <button type="button" className="btn-dashed" onClick={() => setForm((f) => ({ ...f, emails: [...f.emails, ''] }))}>
            + Add a member
          </button>
        )}
      </fieldset>
      <div className={`weights ${ok ? 'weights-ok' : 'weights-bad'}`} aria-live="polite">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Team of {size}, including you</span>
          <span>{note}</span>
        </div>
        <div className="meter-bar">
          <span style={{ width: `${Math.min(100, (size / event.maxTeamSize) * 100)}%` }} />
        </div>
      </div>
    </>
  );
}

// Server errors -> messages per field: team name, member row i, or the member list.
function errorsFor(error, emails) {
  if (!error) return {};
  const out = {};
  const fields = error.fieldErrors ?? {};
  for (const [key, message] of Object.entries(fields)) {
    const row = /^memberEmails\.(\d+)$/.exec(key);
    if (row) out[`member.${row[1]}`] = plainMessage(message);
    else if (key === 'teamName') out.teamName = message;
  }
  const memberMessage = fields.memberEmails ?? (error.details?.field === 'memberEmails' ? error.message : null);
  if (memberMessage) {
    const text = plainMessage(memberMessage);
    const i = emails.findIndex((e) => e.trim() && text.toLowerCase().includes(e.trim().toLowerCase()));
    if (i >= 0) out[`member.${i}`] = text;
    else out.members = text;
  }
  if (error.details?.field === 'teamName' && !out.teamName) out.teamName = error.message;
  return out;
}

export function RegisterPanel({ event, onRegistered }) {
  const mine = useApi(() => registrationsApi.mine(), event.id);
  const [form, setForm] = useState(() => ({ teamName: '', emails: Array.from({ length: Math.max(1, (event.minTeamSize ?? 2) - 1) }, () => '') }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const existing = (mine.data?.registrations ?? []).find((r) => r.event.id === event.id && isActiveRegistration(r));
  const team = event.type === 'team';
  const open = event.registrationOpen && event.entriesLeft > 0;
  const fieldErrors = errorsFor(error, form.emails);
  const size = 1 + form.emails.filter((e) => e.trim()).length;
  const sizeOk = !team || (size >= event.minTeamSize && size <= event.maxTeamSize);
  const shownElsewhere = Object.keys(fieldErrors).length > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = team ? { teamName: form.teamName.trim(), memberEmails: form.emails.map((m) => m.trim()).filter(Boolean) } : {};
      const data = await registrationsApi.register(event.id, body);
      setResult(data);
      onRegistered?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (result) body = <Done registration={result.registration} warning={result.warning} fresh />;
  else if (mine.loading) body = <p role="status">Checking your registrations…</p>;
  else if (existing) body = <Done registration={existing} />;
  else if (!open) {
    body = (
      <>
        <h2 id="reg-h">Take part</h2>
        <p className="field-hint">{registrationText(event)}.</p>
      </>
    );
  } else {
    body = (
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
          <h2 id="reg-h">{team ? 'Register your team' : 'Register'}</h2>
          <span className="field-hint">{placesText(event)}</span>
        </div>
        {team && <TeamFields event={event} form={form} setForm={setForm} fieldErrors={fieldErrors} />}
        {!shownElsewhere && <ErrorAlert error={error} />}
        <div className="fee-row">
          <span>{team ? 'Fee per team' : 'Fee'}</span>
          <strong>{money(event.fee)}</strong>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy || !sizeOk || (team && !form.teamName.trim())}>
          {busy ? 'Registering…' : event.fee > 0 ? `Register ${team ? 'team ' : ''}and hold place` : `Register ${team ? 'team' : ''}`.trim()}
        </button>
        {event.fee > 0 && <p className="field-hint">Your place is held while you pay. Only {team ? 'the team leader' : 'you'} can cancel it.</p>}
      </form>
    );
  }

  return (
    <aside className="register-panel" aria-labelledby="reg-h">
      <ErrorAlert error={mine.error} />
      {body}
    </aside>
  );
}
