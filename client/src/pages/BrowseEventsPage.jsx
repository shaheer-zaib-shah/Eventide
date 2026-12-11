// S3 Browse events (FR-EV-07): published events, filtered by category and
// searched by title, with places left. Open to everyone. A trending banner on
// top cycles through the events filling up fastest.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { eventsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { useAuth } from '../context/AuthContext';
import { EventArt, EventCard } from '../components/EventCard';
import { Icon } from '../components/icons';
import { Avatar, ErrorAlert } from '../components/ui';
import { CATEGORY_TILES, EVENT_KINDS } from '../lib/eventArt';
import { formatRange, money, placesText, takenPercent, venueText } from '../lib/eventFormat';

const PAGE_SIZE = 12;
const SLIDE_MS = 6000;

// Events filling up fastest first; only those still taking entries.
function trending(events) {
  return events
    .filter((e) => e.registrationOpen && e.entriesLeft > 0)
    .sort((a, b) => takenPercent(b) - takenPercent(a))
    .slice(0, 4);
}

function TrendingBanner({ events }) {
  const [index, setIndex] = useState(0);
  const count = events.length;
  const current = events[Math.min(index, count - 1)];

  useEffect(() => {
    if (count < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => clearInterval(timer);
  }, [count]);

  if (!current) return null;
  return (
    <section className="trending" aria-label="Trending events">
      <h2 className="section-title">Trending events</h2>
      <div className="trending-slide">
        <EventArt event={current} size="hero">
          <div className="trending-info">
            <span className="host host-light">
              <Avatar name={current.organizer?.name ?? 'Eventide'} size={30} />
              <span>
                Hosted by <strong>{current.organizer?.name ?? 'the organizer'}</strong>
              </span>
            </span>
            <p className="trending-meta">
              <span>
                <Icon name="calendar" size={16} /> {formatRange(current.startsAt, current.endsAt)}
              </span>
              <span>
                <Icon name="pin" size={16} /> {venueText(current.venue)}
              </span>
            </p>
            <h3>{current.title}</h3>
            <p className="trending-meta">
              <span>
                <Icon name="trophy" size={16} /> {current.prizePool > 0 ? `${money(current.prizePool)} prize pool` : 'Certificates for all'}
              </span>
              <span>
                <Icon name="users" size={16} /> {placesText(current)}
              </span>
            </p>
            <Link to={`/events/${current.id}`} className="btn btn-primary" aria-label={`Register now for ${current.title}`}>
              Register now
              <Icon name="arrowRight" size={17} />
            </Link>
          </div>
        </EventArt>
        {count > 1 && (
          <button type="button" className="trending-next" aria-label="Next trending event" onClick={() => setIndex((index + 1) % count)}>
            <Icon name="chevronRight" />
          </button>
        )}
      </div>
      {count > 1 && (
        <div className="dots">
          {events.map((e, i) => (
            <button
              key={e.id}
              type="button"
              className={i === index ? 'dot is-current' : 'dot'}
              aria-label={`Show ${e.title}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function BrowseEventsPage() {
  const [params] = useSearchParams();
  const urlQ = params.get('q') ?? '';
  const [category, setCategory] = useState('');
  const [text, setText] = useState(urlQ);
  const [q, setQ] = useState(urlQ.trim());
  const [page, setPage] = useState(1);

  // A new search from the top bar replaces the one typed here.
  const [seenUrlQ, setSeenUrlQ] = useState(urlQ);
  if (seenUrlQ !== urlQ) {
    setSeenUrlQ(urlQ);
    setText(urlQ);
    setPage(1);
  }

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
  const showBanner = !category && !q && page === 1;
  const hot = showBanner ? trending(events) : [];

  function pick(value) {
    setCategory(value);
    setPage(1);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Browse events</h1>
          <p className="page-sub">Hackathons, coding contests, workshops and more, each with its own dates. Pick one to see its rounds, rules and fee.</p>
        </div>
      </div>

      {hot.length > 0 && <TrendingBanner events={hot} />}
      {/* Keeps the banner's space while the first page loads, so the page does not jump. */}
      {showBanner && !data && !error && <div className="trending-placeholder" aria-hidden="true" />}

      <form role="search" className="browse-search" onSubmit={(e) => e.preventDefault()}>
        <div className="field field-search">
          <label htmlFor="ev-q" className="field-label">
            Search by title
          </label>
          <div className="input-icon">
            <Icon name="search" size={18} />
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
        </div>
      </form>

      <fieldset className="fieldset">
        <legend className="section-title">Category</legend>
        <div className="tiles">
          {CATEGORY_TILES.map((tile) => {
            const [from, to] = EVENT_KINDS[tile.kind].colours;
            return (
              <button
                key={tile.value}
                type="button"
                className="tile"
                aria-pressed={category === tile.value}
                onClick={() => pick(tile.value)}
                style={{ '--tile-from': from, '--tile-to': to }}
              >
                <span className="tile-icon" aria-hidden="true">
                  <Icon name={EVENT_KINDS[tile.kind].icon} size={22} />
                </span>
                <span className="tile-label">{tile.label}</span>
                <span className="tile-hint">{tile.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <ErrorAlert error={error} />
      <div className="list-head">
        <h2 className="section-title">{q ? `Results for “${q}”` : 'Upcoming events'}</h2>
        <p role="status" className="count-note">
          {loading ? 'Loading events…' : `${total} event${total === 1 ? '' : 's'}`}
        </p>
      </div>

      <div className="event-grid" aria-busy={loading}>
        {events.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
      </div>

      {!loading && !error && events.length === 0 && (
        <div className="empty empty-box">No events match. Try another category or clear the search.</div>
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
