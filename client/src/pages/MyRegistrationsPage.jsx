// Participant: own registrations, alone or in a team (FR-REG-07, FR-REG-08).
import { useState } from 'react';
import { Link } from 'react-router';
import { registrationsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, SavedNote } from '../components/ui';
import { EventArt } from '../components/EventCard';
import { REGISTRATION_STATUS, formatDay, formatMoment, formatTime, isActiveRegistration, memberNames, money, timeLeft } from '../lib/eventFormat';

const TABS = ['Active', 'Past and cancelled', 'All'];

function entryLine(r, userId) {
  if (r.kind !== 'team') return 'Individual';
  return `Team "${r.team.name}" · ${r.team.leaderId === userId ? 'you lead' : 'member'}`;
}

function RegistrationCard({ registration: r, userId, onCancelled }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const active = isActiveRegistration(r);
  const leads = r.kind !== 'team' || r.team.leaderId === userId;
  const pending = r.status === 'pending_payment';
  // A payment was sent and waits for the organizer: nothing more to pay, and the place is kept (FR-REG-06).
  const sent = pending && r.paymentUnderReview;
  const started = new Date(r.event.startsAt) <= new Date();

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const data = await registrationsApi.cancel(r.id);
      onCancelled(data);
    } catch (err) {
      setError(err);
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <article className="event-card reg-card" aria-labelledby={`reg-${r.id}`}>
      <div className="card-top" style={{ alignItems: 'flex-start' }}>
        <EventArt event={r.event} size="thumb" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
          <h2 id={`reg-${r.id}`} style={{ fontSize: 20 }}>
            {r.event.title}
          </h2>
          <p className="field-hint" style={{ fontSize: 14, color: 'var(--ink-soft)' }}>
            {formatDay(r.event.startsAt)} · {formatTime(r.event.startsAt)} · {entryLine(r, userId)}
          </p>
        </div>
        <span className={`badge badge-reg-${r.status}`}>{sent ? 'Payment sent' : REGISTRATION_STATUS[r.status]}</span>
      </div>
      <p style={{ fontSize: 14 }}>{memberNames(r)}</p>
      {sent && (
        <div className="check check-idle">
          <span>Payment sent. The organizer is checking it; your place is kept until they do.</span>
        </div>
      )}
      {pending && !sent && (
        <div className="check check-warn">
          <span>
            Place held until <strong>{formatMoment(r.holdExpiresAt)}</strong> · {timeLeft(r.holdExpiresAt)} left to pay {money(r.event.fee)}.
          </span>
        </div>
      )}
      <ErrorAlert error={error} />
      {confirming && (
        <div className="confirm" role="alertdialog" aria-labelledby={`cancel-q-${r.id}`}>
          <span id={`cancel-q-${r.id}`} style={{ flex: '1 1 260px' }}>
            Cancel this registration?{' '}
            {r.status === 'confirmed' && r.event.fee > 0 ? 'Your payment will be marked for refund.' : 'Your place is released.'}
          </span>
          <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={cancel}>
            Yes, cancel
          </button>
          <button type="button" className="btn btn-plain btn-small" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      )}
      <div className="chips" style={{ alignItems: 'center' }}>
        {pending && !sent && leads && (
          <Link to={`/payments/registrations/${r.id}`} className="btn btn-amber btn-small" aria-label={`Pay now for ${r.event.title}`}>
            Pay now
          </Link>
        )}
        {sent && (
          <Link to={`/payments/registrations/${r.id}`} className="btn btn-outline btn-small" aria-label={`See the payment for ${r.event.title}`}>
            See payment
          </Link>
        )}
        {r.status === 'confirmed' && (r.event.status === 'ongoing' || r.event.status === 'completed') && (
          <Link to={`/participant/registrations/${r.id}/results`} className="btn btn-primary btn-small" aria-label={`Results for ${r.event.title}`}>
            Results
          </Link>
        )}
        <Link to={`/events/${r.event.id}`} className="btn btn-outline btn-small" aria-label={`View event ${r.event.title}`}>
          View event
        </Link>
        {active && !started && leads && !confirming && (
          <button type="button" className="btn btn-danger-outline btn-small" onClick={() => setConfirming(true)} aria-label={`Cancel registration for ${r.event.title}`}>
            Cancel registration
          </button>
        )}
        {active && !leads && <span className="field-hint">Only the team leader can cancel.</span>}
      </div>
    </article>
  );
}

export function MyRegistrationsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('Active');
  const [notice, setNotice] = useState(null);
  const { data, error, loading, setData, reload } = useApi(() => registrationsApi.mine());
  useLiveRefresh([`user:${user.id}`], reload, { types: ['notification'] });
  const all = data?.registrations ?? [];
  const shown = all.filter((r) => tab === 'All' || (tab === 'Active') === isActiveRegistration(r));

  function cancelled({ registration, refundDue }) {
    setData((d) => ({ registrations: d.registrations.map((r) => (r.id === registration.id ? registration : r)) }));
    setNotice(
      `Registration for ${registration.event.title} cancelled. ${refundDue ? 'Your payment is marked for refund.' : 'Its place is free again.'}`
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My registrations</h1>
          <p className="page-sub">Events you entered, alone or in a team. Pay a pending one before its hold ends.</p>
        </div>
      </div>
      <div role="group" aria-label="Show" className="chips">
        {TABS.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={error} />
      {loading && <p role="status">Loading your registrations…</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {shown.map((r) => (
          <RegistrationCard key={r.id} registration={r} userId={user.id} onCancelled={cancelled} />
        ))}
      </div>
      {!loading && !error && shown.length === 0 && (
        <p className="empty" style={{ border: '1px dashed var(--field-border)', borderRadius: 12 }}>
          Nothing here. <Link to="/events">Browse events</Link> to enter one.
        </p>
      )}
    </>
  );
}
