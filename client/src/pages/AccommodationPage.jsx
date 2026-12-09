// Participant: ask for a hostel stay and follow it (FR-ACC-01..03). The
// dates allowed come from the events the participant is confirmed in: from
// the day before the first to 12:00 noon the day after the last.
import { useState } from 'react';
import { Link } from 'react-router';
import { accommodationApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useLiveRefresh } from '../live/useLive';
import { ErrorAlert, TextField } from '../components/ui';
import { money } from '../lib/eventFormat';
import { addDays, nightsBetween, nightsText, ROOM_TYPES, ROOM_TYPE_LABEL, stayDay, STAY_STATUS } from '../lib/stayFormat';

const NOTES = {
  pending_payment: 'Pay the hostel, then send the transaction reference and a screenshot. A room is given once the Admin verifies it.',
  waitlisted: 'Your payment is verified, but no room of this type for you is free on every night. The Admin has been told and you get a room as soon as one frees up.',
  allocated: 'Show your CNIC at the hostel desk when you arrive. Check-out is by 12:00 noon.',
  checked_in: 'You are checked in. Check-out is by 12:00 noon on your last day.',
  checked_out: 'You have checked out. Thank you for staying.',
  cancelled: 'You withdrew this request.',
};

function YourStay({ stay, onChanged }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const status = STAY_STATUS[stay.status];
  const canWithdraw = stay.status === 'pending_payment' || stay.status === 'waitlisted';

  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      onChanged((await accommodationApi.cancel(stay.id)).request);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
    setConfirming(false);
  }

  return (
    <section className="card stay-card" aria-labelledby="stay-h">
      <div className="stay-head">
        <h2 id="stay-h">Your stay</h2>
        <span className={`badge ${status.badge}`}>{status.label}</span>
      </div>
      <dl className="facts stay-facts">
        <div>
          <dt>Room type</dt>
          <dd>{ROOM_TYPE_LABEL[stay.roomType]}</dd>
        </div>
        <div>
          <dt>Check-in</dt>
          <dd>{stayDay(stay.checkIn)}</dd>
        </div>
        <div>
          <dt>Check-out (by 12:00)</dt>
          <dd>{stayDay(stay.checkOut)}</dd>
        </div>
        <div>
          <dt>Charge</dt>
          <dd>
            {money(stay.amount)} <span className="cell-sub">({nightsText(stay.nights)} × {money(stay.pricePerNight)})</span>
          </dd>
        </div>
        <div>
          <dt>Room</dt>
          <dd>{stay.allocation ? stay.allocation.room.name : '—'}</dd>
        </div>
      </dl>
      <p className="field-hint">{NOTES[stay.status]}</p>
      <ErrorAlert error={error} />
      <div className="row-actions">
        {stay.status === 'pending_payment' && (
          <Link to={`/payments/accommodation/${stay.id}`} className="btn btn-primary">
            Pay {money(stay.amount)}
          </Link>
        )}
        {canWithdraw && !confirming && (
          <button type="button" className="btn btn-plain" onClick={() => setConfirming(true)}>
            Withdraw request
          </button>
        )}
        {confirming && (
          <>
            <span className="field-hint">{stay.status === 'waitlisted' ? 'Your payment will be refunded.' : 'Withdraw this request?'}</span>
            <button type="button" className="btn btn-danger-outline" onClick={withdraw} disabled={busy}>
              Yes, withdraw
            </button>
            <button type="button" className="btn btn-plain" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function RequestForm({ window, prices, freeTonight, onSent }) {
  const [roomType, setRoomType] = useState('double');
  const [checkIn, setCheckIn] = useState(window.earliestCheckIn);
  const [checkOut, setCheckOut] = useState(window.latestCheckOut);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const fields = error?.fieldErrors ?? {};
  const nights = nightsBetween(checkIn, checkOut);
  const price = prices[roomType];

  async function submit(e) {
    e.preventDefault();
    if (nights < 1) {
      setError({ message: 'Check-out must be at least one night after check-in.', fieldErrors: { checkOut: 'Must be at least one night after check-in.' } });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSent((await accommodationApi.request({ roomType, checkIn, checkOut })).request);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="card stay-form" onSubmit={submit} noValidate aria-labelledby="ask-h">
      <h2 id="ask-h">Request a room</h2>
      <fieldset className="room-types">
        <legend className="field-label">Room type</legend>
        {ROOM_TYPES.map((t) => (
          <label key={t.value} className={`room-type${roomType === t.value ? ' is-picked' : ''}`}>
            <span className="room-type-name">
              <input type="radio" name="roomType" value={t.value} checked={roomType === t.value} onChange={() => setRoomType(t.value)} />
              {t.label}
            </span>
            <span className="cell-sub">
              {money(prices[t.value])} a night · {t.holds} · {freeTonight[t.value] ?? 0} free tonight
            </span>
          </label>
        ))}
      </fieldset>
      <div className="form-grid-2">
        <TextField
          label="Check-in"
          type="date"
          value={checkIn}
          min={window.earliestCheckIn}
          max={addDays(window.latestCheckOut, -1)}
          onChange={(e) => setCheckIn(e.target.value)}
          error={fields.checkIn}
          hint={`From ${stayDay(window.earliestCheckIn)}`}
        />
        <TextField
          label="Check-out (by 12:00 noon)"
          type="date"
          value={checkOut}
          min={addDays(window.earliestCheckIn, 1)}
          max={window.latestCheckOut}
          onChange={(e) => setCheckOut(e.target.value)}
          error={fields.checkOut}
          hint={`By ${stayDay(window.latestCheckOut)}`}
        />
      </div>
      <p className="stay-sum" aria-live="polite">
        {nights > 0 ? (
          <>
            {nightsText(nights)} × {money(price)} = <strong>{money(price * nights)}</strong>
          </>
        ) : (
          'Pick a check-out date after the check-in date.'
        )}
      </p>
      {Object.keys(fields).length === 0 && <ErrorAlert error={error} />}
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ alignSelf: 'flex-start' }}>
        Request a room
      </button>
    </form>
  );
}

export function AccommodationPage() {
  const { user } = useAuth();
  const { data, error, loading, reload, setData } = useApi(() => accommodationApi.overview());
  useLiveRefresh([`user:${user.id}`], reload, { types: ['accommodation', 'notification'] });
  const win = data?.window;
  const stay = data?.request;
  const showForm = data && win?.earliestCheckIn && (!stay || stay.status === 'cancelled' || stay.status === 'checked_out');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Accommodation</h1>
          <p className="page-sub">Stay in the Eventide hostel while your events run. Rooms are for one gender; you pay per night.</p>
        </div>
      </div>
      <ErrorAlert error={error} />
      {loading && !data && <p role="status">Loading…</p>}
      {data && !win.earliestCheckIn && (
        <div className="card empty-card">
          <p>You need a confirmed registration in an event before asking for a room.</p>
          <Link to="/events" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
            Browse events
          </Link>
        </div>
      )}
      {win?.earliestCheckIn && (
        <p className="page-sub stay-window">
          You are confirmed in {win.events.map((e) => e.title).join(', ')}. You can stay from <strong>{stayDay(win.earliestCheckIn)}</strong> and must check out by{' '}
          <strong>12:00 noon on {stayDay(win.latestCheckOut)}</strong>.
        </p>
      )}
      {stay && <YourStay stay={stay} onChanged={(request) => setData((d) => ({ ...d, request }))} />}
      {showForm && <RequestForm window={win} prices={data.prices} freeTonight={data.freeTonight} onSent={(request) => setData((d) => ({ ...d, request }))} />}
    </>
  );
}
