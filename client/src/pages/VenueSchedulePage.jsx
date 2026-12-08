// Organizer / Admin: which venues are booked on a day (FR-EV-03, FR-EV-09).
// One lane per venue, 08:00-22:00; own events solid, others grey, drafts dashed.
import { useState } from 'react';
import { Link } from 'react-router';
import { venuesApi } from '../api/eventsApi';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { VENUE_TYPE_LABEL, formatTime, localDate } from '../lib/eventFormat';

const FIRST_HOUR = 8;
const HOURS = 14;
const TICKS = [8, 10, 12, 14, 16, 18, 20, 22];

function shiftDay(date, days) {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return localDate(d.toISOString());
}

function Arrow({ flip }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function VenueSchedulePage() {
  const { user } = useAuth();
  const [date, setDate] = useState(() => localDate(new Date().toISOString()));
  const { data, error, loading } = useApi(() => venuesApi.schedule(date), date);
  const lanes = data?.venues ?? [];
  const dayStart = new Date(`${date}T00:00`).getTime() + FIRST_HOUR * 3600000;
  const span = HOURS * 3600000;

  function place(r) {
    const left = Math.max(0, (new Date(r.startsAt).getTime() - dayStart) / span);
    const right = Math.min(1, (new Date(r.endsAt).getTime() - dayStart) / span);
    return { left: `${left * 100}%`, width: `${Math.max(0.02, right - left) * 100}%` };
  }

  function kind(r) {
    if (r.status === 'draft') return 'block-draft';
    return r.organizerId === user.id ? 'block-mine' : 'block-other';
  }

  const label = new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const booked = lanes.reduce((n, l) => n + l.rounds.length, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Venue schedule</h1>
          <p className="page-sub">See which venues are free before you plan a round.</p>
        </div>
        <div className="day-picker">
          <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => setDate(shiftDay(date, -1))}>
            <Arrow />
          </button>
          <div className="field">
            <label htmlFor="sched-date" className="field-label">
              Day
            </label>
            <input id="sched-date" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
          <button type="button" className="icon-btn" aria-label="Next day" onClick={() => setDate(shiftDay(date, 1))}>
            <Arrow flip />
          </button>
        </div>
      </div>

      <div className="legend">
        <span>
          <span className="swatch" style={{ background: 'var(--navy)' }} />
          Your events
        </span>
        <span>
          <span className="swatch" style={{ background: '#bfc1d3' }} />
          Other events
        </span>
        <span>
          <span className="swatch" style={{ border: '2px dashed #8e90a6' }} />
          Drafts (not public yet)
        </span>
      </div>

      <ErrorAlert error={error} />
      <h2 style={{ fontSize: 18 }} role="status">
        {label} {loading ? '· loading…' : `· ${booked} booking${booked === 1 ? '' : 's'}`}
      </h2>

      <div className="table-box">
        <div className="timeline" aria-busy={loading}>
          <div className="timeline-row" aria-hidden="true">
            <span />
            <div style={{ position: 'relative', height: 18, fontSize: 12, color: 'var(--hint)' }}>
              {TICKS.map((h) => (
                <span key={h} style={{ position: 'absolute', left: `${((h - FIRST_HOUR) / HOURS) * 100}%`, transform: h === 22 ? 'translateX(-100%)' : undefined }}>
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>
          {lanes.map(({ venue, rounds }) => (
            <div key={venue.id} className="timeline-row">
              <div className="timeline-venue">
                <strong>{venue.name}</strong>
                <span>
                  {VENUE_TYPE_LABEL[venue.type] ?? venue.type} · {venue.capacity} seats
                </span>
              </div>
              <ul className="timeline-lane" aria-label={`${venue.name} bookings`} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                {rounds.length === 0 && <li className="visually-hidden">Free all day</li>}
                {rounds.map((r) => {
                  const text = `${r.eventTitle}${r.roundName !== 'Main' ? ` · ${r.roundName}` : ''}`;
                  const time = `${formatTime(r.startsAt)}–${formatTime(r.endsAt)}`;
                  const mine = r.organizerId === user.id || user.role === 'admin';
                  return (
                    <li key={r.roundId} className={`timeline-block ${kind(r)}`} style={place(r)} title={`${text}, ${time}`}>
                      {mine ? (
                        <Link to={`/organizer/events/${r.eventId}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          <strong>{text}</strong>
                        </Link>
                      ) : (
                        <strong>{text}</strong>
                      )}
                      <span>{time}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {!loading && lanes.length === 0 && !error && <p className="empty">No venues yet.</p>}
        </div>
      </div>
    </>
  );
}
