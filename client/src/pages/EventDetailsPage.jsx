// S4 Event details: facts, description, rules, rounds with their scoring
// criteria, and the "Take part" box. Open to everyone; drafts only to their
// organizer and the Admin (the server decides).
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { eventsApi, judgingApi } from '../api/eventsApi';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { LiveBadge } from '../components/LiveBadge';
import { BackLink, CategoryTag, PlacesMeter, StatusBadge } from '../components/eventUi';
import { Avatar, ErrorAlert } from '../components/ui';
import { EventArt } from '../components/EventCard';
import { Icon } from '../components/icons';
import { RegisterPanel } from '../components/RegisterPanel';
import { entryText, formatDay, formatRange, formatTime, money, registrationText } from '../lib/eventFormat';
import { PLACE_LABEL, score } from '../lib/judgingFormat';

function RoundItem({ round, startOpen }) {
  const [open, setOpen] = useState(startOpen);
  const panelId = `round-${round.id}-criteria`;
  return (
    <li className="round-item">
      <button type="button" className="round-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <span className="round-num">{round.order}</span>
        <span className="round-name">{round.name}</span>
        <span className="round-meta">
          {formatRange(round.startsAt, round.endsAt)} · {round.venue.name}
        </span>
      </button>
      {open && (
        <div id={panelId} style={{ overflowX: 'auto' }}>
          {round.criteria.length ? (
            <table className="table">
              <caption style={{ textAlign: 'left', padding: '12px 16px 4px', fontSize: 13, color: 'var(--hint)' }}>
                How judges score this round
              </caption>
              <thead>
                <tr>
                  <th scope="col">Criterion</th>
                  <th scope="col">Max marks</th>
                  <th scope="col">Weight</th>
                </tr>
              </thead>
              <tbody>
                {round.criteria.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.maxMarks}</td>
                    <td>{c.weight}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p style={{ padding: '12px 16px', fontSize: 14, color: 'var(--hint)' }}>Scoring criteria have not been set yet.</p>
          )}
        </div>
      )}
    </li>
  );
}

function TakePart({ event, user }) {
  const canManage = user && (user.role === 'admin' || user.id === event.organizer.id);
  const open = event.registrationOpen && event.entriesLeft > 0;
  return (
    <aside className="take-part" aria-labelledby="take-h">
      <h2 id="take-h">Take part</h2>
      <p className="price">{money(event.fee)}</p>
      <p>
        {event.type === 'team' ? `per team (${entryText(event).toLowerCase()}).` : 'per participant.'} After you register, your
        place is held while you pay.
      </p>
      <PlacesMeter event={event} />
      {canManage ? (
        <Link to={`/organizer/events/${event.id}`} className="btn btn-amber">
          Manage this event
        </Link>
      ) : !user && open ? (
        <Link to="/login" state={{ from: `/events/${event.id}` }} className="btn btn-amber">
          Log in to register
        </Link>
      ) : (
        <button type="button" className="btn btn-amber" disabled>
          {open ? 'Participants register here' : registrationText(event)}
        </button>
      )}
      <p>Registration closes when the first round starts.</p>
    </aside>
  );
}

// FR-JDG-05: once the final round is published, its top three are shown here.
function Winners({ eventId }) {
  const { data } = useApi(() => judgingApi.winners(eventId), eventId);
  const winners = data?.winners ?? [];
  if (!winners.length) return null;
  return (
    <section className="panel" aria-labelledby="winners-h">
      <h2 id="winners-h">Winners</h2>
      <div className="podium">
        {winners.map((w) => (
          <div key={w.registrationId} className={`podium-card${w.place === 1 ? ' podium-first' : ''}`}>
            <span className="podium-place">{PLACE_LABEL[w.place]}</span>
            <span className="podium-name">{w.name}</span>
            <span className="cell-sub">{score(w.score)} / 10</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function EventDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi(() => eventsApi.get(id), id);
  const liveStatus = useLiveRefresh(user ? [`event:${id}`] : [], reload);
  const event = data?.event;
  const back = user?.role === 'organizer' ? { to: '/organizer/events', label: 'My events' } : { to: '/events', label: 'All events' };

  if (loading && !event) return <p role="status">Loading event…</p>;
  if (error) {
    return (
      <>
        <BackLink to={back.to}>{back.label}</BackLink>
        <h1>{error.status === 404 ? 'Event not found' : 'Could not load this event'}</h1>
        <ErrorAlert error={error.status === 404 ? 'This event does not exist or is not public yet.' : error} />
      </>
    );
  }

  return (
    <>
      <BackLink to={back.to}>{back.label}</BackLink>
      <div className="detail-hero">
        <EventArt event={event} size="hero">
          <div className="detail-hero-info">
            <div className="chips" style={{ alignItems: 'center' }}>
              <CategoryTag category={event.category} />
              {event.status === 'published' ? (
                <span className={`badge ${event.registrationOpen ? 'badge-published' : 'badge-draft'}`}>{registrationText(event)}</span>
              ) : (
                <StatusBadge status={event.status} />
              )}
            </div>
            <h1>{event.title}</h1>
            <p className="host host-light">
              <Avatar name={event.organizer.name} size={28} />
              <span>Organized by {event.organizer.name}</span>
            </p>
            <p className="trending-meta">
              <span>
                <Icon name="calendar" size={16} /> {formatRange(event.startsAt, event.endsAt)}
              </span>
              <span>
                <Icon name="users" size={16} /> {entryText(event)}
              </span>
              {event.prizePool > 0 && (
                <span>
                  <Icon name="trophy" size={16} /> {money(event.prizePool)} prize pool
                </span>
              )}
            </p>
          </div>
        </EventArt>
      </div>

      <div className="columns">
        <div className="main-col">
          {event.rounds.some((r) => r.resultsPublished) && <Winners eventId={event.id} />}
          <section className="panel" aria-labelledby="facts-h">
            <h2 id="facts-h">At a glance</h2>
            <dl className="facts-grid">
              <div>
                <dt>Date</dt>
                <dd>{formatDay(event.startsAt)}</dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd>
                  {formatTime(event.startsAt)}–{formatTime(event.endsAt)}
                </dd>
              </div>
              <div>
                <dt>Entry</dt>
                <dd>{entryText(event)}</dd>
              </div>
              <div>
                <dt>Places</dt>
                <dd>
                  {event.entriesLeft} of {event.maxEntries} left <LiveBadge status={liveStatus} />
                </dd>
              </div>
              <div>
                <dt>Registration fee</dt>
                <dd>{money(event.fee)}</dd>
              </div>
              <div>
                <dt>Prize pool</dt>
                <dd>{event.prizePool > 0 ? money(event.prizePool) : '—'}</dd>
              </div>
            </dl>
          </section>

          {(event.description || event.rules) && (
            <section className="panel" aria-labelledby="about-h">
              <h2 id="about-h">About</h2>
              {event.description && <p className="prose">{event.description}</p>}
              {event.rules && (
                <>
                  <h3>Rules</h3>
                  <p className="prose">{event.rules}</p>
                </>
              )}
            </section>
          )}

          <section className="panel" aria-labelledby="rounds-h">
            <h2 id="rounds-h">Rounds</h2>
            <ol className="round-list">
              {event.rounds.map((round, i) => (
                <RoundItem key={round.id} round={round} startOpen={i === 0} />
              ))}
            </ol>
          </section>
        </div>
        <div className="side-col">
          {user?.role === 'participant' ? (
            <RegisterPanel event={event} onRegistered={reload} />
          ) : (
            <TakePart event={event} user={user} />
          )}
        </div>
      </div>
    </>
  );
}
