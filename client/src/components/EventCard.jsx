// Event cover and card in the browse grid: a generated cover for the kind of
// event, who is hosting, where and when, the fee and places left.
import { useId } from 'react';
import { Link } from 'react-router';
import { eventArt } from '../lib/eventArt';
import { entryText, formatRange, money, registrationText, venueText } from '../lib/eventFormat';
import { Icon } from './icons';
import { Avatar } from './ui';
import { CategoryTag, PlacesMeter } from './eventUi';

export function EventArt({ event, size = 'card', children }) {
  const art = eventArt(event);
  const patternId = useId();
  const [from, to] = art.colours;
  return (
    <div
      className={`event-art event-art-${size}`}
      style={{
        '--art-from': from,
        '--art-to': to,
        '--art-glow': art.glow,
      }}
    >
      <svg className="event-art-pattern" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id={patternId} width="18" height="18" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.3" fill="#fff" opacity="0.18" />
          </pattern>
        </defs>
        <rect width="400" height="200" fill={`url(#${patternId})`} />
        <circle cx="330" cy="40" r="90" fill="none" stroke="#fff" strokeOpacity="0.12" strokeWidth="1.5" />
        <circle cx="330" cy="40" r="55" fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="1.5" />
        <path d="M0 160 Q100 120 200 150 T400 130" fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="2" />
      </svg>
      <span className="event-art-icon" aria-hidden="true">
        <Icon name={art.icon} size={size === 'hero' ? 64 : 40} strokeWidth={1.5} />
      </span>
      <span className="event-art-kind">{art.label}</span>
      {children}
    </div>
  );
}

function DateChip({ iso }) {
  const d = new Date(iso);
  return (
    <span className="date-chip" aria-hidden="true">
      <strong>{d.getDate()}</strong>
      {d.toLocaleDateString('en-GB', { month: 'short' })}
    </span>
  );
}

export function EventCard({ event }) {
  const open = event.registrationOpen && event.entriesLeft > 0;
  return (
    <article className="event-card" aria-labelledby={`ev-${event.id}`}>
      <EventArt event={event}>
        <span className="event-art-top">
          <CategoryTag category={event.category} />
          <DateChip iso={event.startsAt} />
        </span>
      </EventArt>
      <div className="event-card-body">
        <div className="card-top">
          {event.organizer?.name ? (
            <span className="host">
              <Avatar name={event.organizer.name} size={24} />
              <span>
                Hosted by <strong>{event.organizer.name}</strong>
              </span>
            </span>
          ) : (
            <span />
          )}
          <span className={open ? 'open-yes' : 'open-no'}>{registrationText(event)}</span>
        </div>
        <h2 id={`ev-${event.id}`}>{event.title}</h2>
        <ul className="event-facts">
          <li>
            <Icon name="pin" size={17} />
            <span>{venueText(event.venue)}</span>
          </li>
          <li>
            <Icon name="calendar" size={17} />
            <span>{formatRange(event.startsAt, event.endsAt)}</span>
          </li>
          <li>
            <Icon name="users" size={17} />
            <span>{entryText(event)}</span>
          </li>
        </ul>
        <div className="money-row">
          <span>
            <small>Fee</small>
            <strong>{money(event.fee)}</strong>
          </span>
          <span>
            <small>Prize pool</small>
            <strong className="prize">{event.prizePool > 0 ? money(event.prizePool) : '—'}</strong>
          </span>
        </div>
        <PlacesMeter event={event} />
        <Link to={`/events/${event.id}`} className="btn btn-plain" aria-label={`View details of ${event.title}`}>
          View details
          <Icon name="arrowRight" size={17} />
        </Link>
      </div>
    </article>
  );
}
