// Event details form, used to create an event (S9) and to edit one.
// Create also picks the venue of the first round and shows a live venue
// check (bookings that day, clash, seats) from the venue schedule. The
// server checks everything again when the form is saved.
import { useState } from 'react';
import { venuesApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert, SelectField, TextField } from './ui';
import { CATEGORIES, formatTime, localDate, seatsNeeded, toIso } from '../lib/eventFormat';

const DAY_START = 8; // the venue check lane shows 08:00-20:00
const DAY_HOURS = 12;

function initialForm(event) {
  if (!event) {
    return {
      title: '', category: 'tech', type: 'team', minTeamSize: '2', maxTeamSize: '3', maxEntries: '20',
      fee: '0', prizePool: '0', paymentDetails: '', description: '', rules: '', venueId: '',
      startDate: '', startTime: '09:00', endDate: '', endTime: '12:00',
    };
  }
  return {
    title: event.title, category: event.category, type: event.type,
    minTeamSize: String(event.minTeamSize ?? 2), maxTeamSize: String(event.maxTeamSize ?? 3),
    maxEntries: String(event.maxEntries), fee: String(event.fee), prizePool: String(event.prizePool),
    paymentDetails: event.paymentDetails ?? '',
    description: event.description, rules: event.rules, venueId: '',
    startDate: localDate(event.startsAt), startTime: formatTime(event.startsAt),
    endDate: localDate(event.endsAt), endTime: formatTime(event.endsAt),
  };
}

// The request body: everything for create; only what changed for edit.
function toBody(form, event) {
  const all = {
    title: form.title,
    category: form.category,
    type: form.type,
    maxEntries: Number(form.maxEntries),
    fee: Number(form.fee || 0),
    prizePool: Number(form.prizePool || 0),
    paymentDetails: Number(form.fee || 0) > 0 ? form.paymentDetails.trim() : '',
    description: form.description,
    rules: form.rules,
    startsAt: toIso(form.startDate, form.startTime),
    endsAt: toIso(form.endDate || form.startDate, form.endTime),
  };
  if (form.type === 'team') {
    all.minTeamSize = Number(form.minTeamSize);
    all.maxTeamSize = Number(form.maxTeamSize);
  }
  if (!event) return { ...all, venueId: Number(form.venueId) };

  const changes = {};
  for (const [key, value] of Object.entries(all)) {
    const before = key === 'startsAt' || key === 'endsAt' ? new Date(event[key]).toISOString() : event[key];
    if (value !== before) changes[key] = value;
  }
  if (form.type === 'individual' && event.type === 'team') {
    changes.minTeamSize = null;
    changes.maxTeamSize = null;
  }
  return changes;
}

// What the venue check sees: bookings that day, a clash, seats. null until
// a venue, day and times are picked.
function checkVenue(form, venues, schedule) {
  const venue = venues.find((v) => String(v.id) === form.venueId);
  const start = toIso(form.startDate, form.startTime);
  const end = toIso(form.endDate || form.startDate, form.endTime);
  if (!venue || !start || !end) return null;
  const lane = schedule?.venues.find((l) => l.venue.id === venue.id);
  const rounds = lane?.rounds ?? [];
  const badTime = new Date(end) <= new Date(start);
  const clash = rounds.find((r) => new Date(start) < new Date(r.endsAt) && new Date(r.startsAt) < new Date(end));
  const seats = seatsNeeded(form);
  return { venue, start, end, rounds, badTime, clash, seats, tooSmall: seats > venue.capacity, blocked: badTime || Boolean(clash) || seats > venue.capacity };
}

// Live venue check for the create form.
function VenueCheck({ form, check, loading }) {
  if (!check) {
    return <div className="check check-idle">Pick a venue, date and times to check the venue.</div>;
  }
  const { venue, start, end, rounds, badTime, clash, seats, tooSmall } = check;
  const label = form.type === 'team' ? ` (${form.maxEntries || 0} teams × ${form.maxTeamSize || 0})` : '';
  const dayStart = new Date(`${form.startDate}T00:00`).getTime() + DAY_START * 3600000;
  const position = (from, to) => {
    const left = Math.max(0, (new Date(from).getTime() - dayStart) / (DAY_HOURS * 3600000));
    const right = Math.min(1, (new Date(to).getTime() - dayStart) / (DAY_HOURS * 3600000));
    return { left: `${left * 100}%`, width: `${Math.max(0.01, right - left) * 100}%` };
  };

  return (
    <>
      <p style={{ fontSize: 14, color: 'var(--ink-soft)' }}>
        {venue.name} on {new Date(start).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
      </p>
      <div className="day-lane" aria-hidden="true">
        {rounds.map((r) => (
          <div key={r.roundId} className="booked" style={position(r.startsAt, r.endsAt)}>
            {r.eventTitle} {formatTime(r.startsAt)}–{formatTime(r.endsAt)}
          </div>
        ))}
        {!badTime && <div className={`mine${clash ? ' bad' : ''}`} style={position(start, end)} />}
      </div>
      <div className="lane-scale" aria-hidden="true">
        <span>08:00</span>
        <span>14:00</span>
        <span>20:00</span>
      </div>
      <div className="legend" aria-hidden="true">
        <span>
          <span className="swatch" style={{ background: '#6e7088' }} />
          Booked
        </span>
        <span>
          <span className="swatch" style={{ border: '2px solid var(--navy)' }} />
          Your event
        </span>
      </div>
      <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {loading ? (
          <div className="check check-idle">Checking bookings…</div>
        ) : badTime ? (
          <div className="check check-bad">
            <strong>Check the times</strong>The end must be after the start.
          </div>
        ) : clash ? (
          <div className="check check-bad">
            <strong>Venue clash</strong>
            {venue.name} is booked {formatTime(clash.startsAt)}–{formatTime(clash.endsAt)} by {clash.eventTitle}. Try{' '}
            {formatTime(clash.endsAt)} or later, or another venue.
          </div>
        ) : (
          <div className="check check-ok">
            <strong>Venue is free</strong>
            {venue.name} has nothing else booked {formatTime(start)}–{formatTime(end)}.
          </div>
        )}
        {tooSmall ? (
          <div className="check check-warn">
            <strong>Not enough seats</strong>
            {venue.name} seats {venue.capacity}, but this event needs {seats}
            {label}.
          </div>
        ) : (
          <div className="check check-ok">
            <strong>Seats are fine</strong>Needs {seats} of {venue.capacity} seats{label}.
          </div>
        )}
      </div>
    </>
  );
}

export function EventForm({ event = null, onSaved, onCancel, save }) {
  const creating = !event;
  const locked = !creating && event.status !== 'draft'; // fee and entry type are fixed once published
  const [form, setForm] = useState(() => initialForm(event));
  const [error, setError] = useState(null);
  const [localErrors, setLocalErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const venuesState = useApi(() => (creating ? venuesApi.list() : Promise.resolve({ venues: [] })), creating);
  const venues = venuesState.data?.venues ?? [];
  const scheduleState = useApi(
    () => (creating && form.startDate ? venuesApi.schedule(form.startDate) : Promise.resolve(null)),
    creating ? form.startDate : null
  );

  const check = creating ? checkVenue(form, venues, scheduleState.data) : null;
  const blocked = Boolean(check?.blocked) || scheduleState.loading;

  const fieldErrors = { ...(error?.fieldErrors ?? {}), ...localErrors };
  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [field]: value, ...(field === 'startDate' && (!f.endDate || f.endDate === f.startDate) ? { endDate: value } : {}) }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    const start = toIso(form.startDate, form.startTime);
    const end = toIso(form.endDate || form.startDate, form.endTime);
    const problems = {};
    if (!start) problems.startsAt = 'Pick a start date and time.';
    else if (end && new Date(end) <= new Date(start)) problems.endsAt = 'The end must be after the start.';
    if (creating && !form.venueId) problems.venueId = 'Pick a venue.';
    setLocalErrors(problems);
    if (Object.keys(problems).length) return;

    const body = toBody(form, event);
    if (!creating && Object.keys(body).length === 0) {
      onCancel?.();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { event: saved } = await save(body);
      onSaved(saved);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const detailFields = (
    <section className="panel" aria-labelledby="det-h">
      <h2 id="det-h">Details</h2>
      <div className="form-grid">
        <div className="full">
          <TextField label="Title" value={form.title} onChange={set('title')} error={fieldErrors.title} />
        </div>
        <SelectField label="Category" value={form.category} onChange={set('category')}>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
        <fieldset className="fieldset">
          <legend>Entry</legend>
          <div className="segmented">
            {[
              ['individual', 'Individual'],
              ['team', 'Team'],
            ].map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.type === value}
                disabled={locked}
                onClick={() => setForm((f) => ({ ...f, type: value }))}
              >
                {text}
              </button>
            ))}
          </div>
        </fieldset>
        {form.type === 'team' && (
          <>
            <TextField
              label="Smallest team"
              type="number"
              min="2"
              max="10"
              value={form.minTeamSize}
              onChange={set('minTeamSize')}
              disabled={locked}
              error={fieldErrors.minTeamSize}
            />
            <TextField
              label="Largest team"
              type="number"
              min="2"
              max="10"
              value={form.maxTeamSize}
              onChange={set('maxTeamSize')}
              disabled={locked}
              error={fieldErrors.maxTeamSize}
              hint="2 to 10 people."
            />
          </>
        )}
        <TextField
          label={form.type === 'team' ? 'Maximum teams' : 'Maximum participants'}
          type="number"
          min="1"
          value={form.maxEntries}
          onChange={set('maxEntries')}
          error={fieldErrors.maxEntries}
        />
        <TextField
          label="Registration fee (PKR)"
          type="number"
          min="0"
          value={form.fee}
          onChange={set('fee')}
          disabled={locked}
          error={fieldErrors.fee}
          hint={locked ? 'Fixed once the event is published.' : undefined}
        />
        <TextField label="Prize pool (PKR)" type="number" min="0" value={form.prizePool} onChange={set('prizePool')} error={fieldErrors.prizePool} />
        {Number(form.fee || 0) > 0 && (
          <div className="field full">
            <label htmlFor="ev-paydetails" className="field-label">
              Payment details <span className="optional">(needed to publish a paid event)</span>
            </label>
            <textarea
              id="ev-paydetails"
              className="textarea"
              rows={4}
              maxLength={500}
              value={form.paymentDetails}
              onChange={set('paymentDetails')}
              aria-invalid={fieldErrors.paymentDetails ? 'true' : undefined}
              aria-describedby="ev-paydetails-hint"
            />
            {fieldErrors.paymentDetails && <span className="field-error">{fieldErrors.paymentDetails}</span>}
            <span id="ev-paydetails-hint" className="field-hint">
              Participants see this on the Pay screen. Give the accounts you will check when you verify payments. Up to 500 characters.
            </span>
          </div>
        )}
        <div className="field full">
          <label htmlFor="ev-desc" className="field-label">
            Description
          </label>
          <textarea id="ev-desc" className="textarea" rows={3} value={form.description} onChange={set('description')} />
        </div>
        <div className="field full">
          <label htmlFor="ev-rules" className="field-label">
            Rules
          </label>
          <textarea id="ev-rules" className="textarea" rows={3} value={form.rules} onChange={set('rules')} />
        </div>
      </div>
    </section>
  );

  const timeFields = (
    <section className="panel" aria-labelledby="when-h">
      <h2 id="when-h">{creating ? 'Venue and time' : 'Time'}</h2>
      {!creating && <p className="field-hint">A round that filled the old time moves with the event. Change other rounds below.</p>}
      <div className="form-grid">
        {creating && (
          <div className="full">
            <SelectField label="Venue" value={form.venueId} onChange={set('venueId')} aria-invalid={fieldErrors.venueId ? 'true' : undefined}>
              <option value="">Choose a venue</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.capacity} seats)
                </option>
              ))}
            </SelectField>
            {fieldErrors.venueId && <p className="field-error">{fieldErrors.venueId}</p>}
          </div>
        )}
        <TextField label="Start date" type="date" value={form.startDate} onChange={set('startDate')} error={fieldErrors.startsAt} />
        <TextField label="Start time" type="time" value={form.startTime} onChange={set('startTime')} />
        <TextField label="End date" type="date" value={form.endDate} onChange={set('endDate')} error={fieldErrors.endsAt} />
        <TextField label="End time" type="time" value={form.endTime} onChange={set('endTime')} />
      </div>
    </section>
  );

  const hasFieldErrors = Object.keys(error?.fieldErrors ?? {}).length > 0;

  return (
    <form className="columns" onSubmit={handleSubmit} noValidate>
      <div className="main-col">
        {!hasFieldErrors && <ErrorAlert error={error} />}
        {detailFields}
        {timeFields}
        {!creating && (
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" className="btn btn-plain" onClick={onCancel}>
              Cancel
            </button>
          </div>
        )}
      </div>
      {creating && (
        <div className="side-col">
          <aside className="panel" aria-labelledby="chk-h">
            <h2 id="chk-h">Venue check</h2>
            <VenueCheck form={form} check={check} loading={scheduleState.loading} />
            <button type="submit" className="btn btn-primary" disabled={busy || blocked}>
              {busy ? 'Saving…' : 'Save as draft'}
            </button>
            <p className="field-hint">{check?.blocked ? 'Fix the venue check to save.' : 'The server checks the venue again when you save.'}</p>
          </aside>
        </div>
      )}
    </form>
  );
}
