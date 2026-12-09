// S3 Browse events (FR-EV-07): published events, filtered by category and
// searched by title, with places left. Open to everyone.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { eventsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { useAuth } from '../context/AuthContext';
import { CategoryTag, PlacesMeter } from '../components/eventUi';
import { ErrorAlert } from '../components/ui';
import { CATEGORIES, entryText, formatRange, money, registrationText, venueText } from '../lib/eventFormat';

const PAGE_SIZE = 12;

export function BrowseEventsPage() {
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  // Search runs after a short pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const { data, error, loading, reload } = useApi(() => eventsApi.browse({ category, q, page, pageSize: PAGE_SIZE }), [category, q, page]);
  const events = data?.events ?? [];
  const { user } = useAuth();
  useLiveRefresh(user ? events.map((e) => `event:${e.id}`) : [], reload);
  const total = data?.total ?? 0;

  function pick(value) {
    setCategory(value);
    setPage(1);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Browse events</h1>
          <p className="page-sub">Competitions and events open on Eventide. Pick one to see its rounds, rules and fee.</p>
        </div>
      </div>

      <form role="search" className="filters" onSubmit={(e) => e.preventDefault()} style={{ gap: 16 }}>
        <div className="field field-search">
          <label htmlFor="ev-q" className="field-label">
            Search by title
          </label>
          <input
            id="ev-q"
            type="search"
            className="input"
            placeholder="e.g. Hackathon"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <fieldset className="fieldset">
          <legend>Category</legend>
          <div className="chips">
            {[{ value: '', label: 'All' }, ...CATEGORIES].map((c) => (
              <button key={c.value} type="button" className="chip" aria-pressed={category === c.value} onClick={() => pick(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>
      </form>

      <ErrorAlert error={error} />
      <p role="status" style={{ fontSize: 14, color: 'var(--muted)' }}>
        {loading ? 'Loading events…' : `${total} event${total === 1 ? '' : 's'}`}
      </p>

      <div className="event-grid" aria-busy={loading}>
        {events.map((event) => (
          <article key={event.id} className="event-card" aria-labelledby={`ev-${event.id}`}>
            <div className="card-top">
              <CategoryTag category={event.category} />
              <span className={event.registrationOpen && event.entriesLeft > 0 ? 'open-yes' : 'open-no'}>{registrationText(event)}</span>
            </div>
            <h2 id={`ev-${event.id}`}>{event.title}</h2>
            <dl className="kv">
              <dt>When</dt>
              <dd>{formatRange(event.startsAt, event.endsAt)}</dd>
              <dt>Where</dt>
              <dd>{venueText(event.venue)}</dd>
              <dt>Entry</dt>
              <dd>{entryText(event)}</dd>
              <dt>Fee</dt>
              <dd>{money(event.fee)}</dd>
              <dt>Prize</dt>
              <dd>{event.prizePool > 0 ? money(event.prizePool) : '—'}</dd>
            </dl>
            <PlacesMeter event={event} />
            <Link to={`/events/${event.id}`} className="btn btn-outline" aria-label={`View details of ${event.title}`}>
              View details
            </Link>
          </article>
        ))}
      </div>

      {!loading && !error && events.length === 0 && (
        <div className="empty" style={{ border: '1px dashed var(--field-border)', borderRadius: 12 }}>
          No events match. Try another category or clear the search.
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="pager">
          <span>
            Page {page} of {Math.ceil(total / PAGE_SIZE)}
          </span>
          <div>
            <button type="button" className="btn btn-plain btn-small" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              type="button"
              className="btn btn-plain btn-small"
              disabled={page * PAGE_SIZE >= total || loading}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}
