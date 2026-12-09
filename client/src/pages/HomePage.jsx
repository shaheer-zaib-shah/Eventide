// Landing page of every role: a greeting, a few numbers, what needs the
// user's attention, and their event chats on the right. Each block loads on
// its own and simply stays out of the way if its data cannot be loaded.
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { eventsApi, judgingApi, registrationsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ChatsPanel } from '../components/ChatsPanel';
import { EventArt, EventCard } from '../components/EventCard';
import { StatusBadge } from '../components/eventUi';
import { Icon, iconForPath } from '../components/icons';
import { formatDay, formatTime, isActiveRegistration, REGISTRATION_STATUS, timeLeft } from '../lib/eventFormat';

const DESCRIPTIONS = {
  'Browse events': 'See every competition, its fee and seats left, and register.',
  'My registrations': 'Your seats, held places and payment status.',
  Payments: 'Upload payment proof and see what is confirmed.',
  Users: 'Find accounts, create organizers and judges.',
  Venues: 'Rooms, halls and labs with their capacity.',
  Packages: 'Sponsorship packages and what each includes.',
  Settings: 'How long an unpaid seat is held.',
  'My events': 'Create events, set fees, rounds and schedules.',
  'Venue schedule': 'See which venues are free and when.',
  Registrations: 'Who signed up for your events.',
  'Score teams': 'Enter scores for the rounds you judge.',
  'Event chat': 'Talk with the teams and judges of an event.',
  Leaderboards: 'Scores as judges submit them.',
  Deliverables: 'What your package promises, and its progress.',
};

const CHAT_ROLES = ['participant', 'organizer', 'judge', 'admin'];

function firstNameOf(user) {
  return user.role === 'admin' ? 'Admin' : user.fullName.replace(/^Dr\.?\s+/i, '').split(' ')[0];
}

export function StatTile({ label, value, icon, tone = 'accent' }) {
  return (
    <div className={`stat stat-${tone}`}>
      <dt>
        <span className="stat-icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        {label}
      </dt>
      <dd>{value ?? '–'}</dd>
    </div>
  );
}

function Shortcuts({ menu }) {
  const items = menu.slice(1).filter((item) => DESCRIPTIONS[item.label]).slice(0, 3);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="shortcuts-title" className="dash-section">
      <h2 id="shortcuts-title" className="section-title">
        Quick actions
      </h2>
      <div className="shortcuts">
        {items.map((item) => (
          <Link key={item.path} to={item.path} className="shortcut">
            <span className="shortcut-icon" aria-hidden="true">
              <Icon name={iconForPath(item.path)} size={20} />
            </span>
            <span className="shortcut-title">
              {item.label}
              <Icon name="arrowRight" size={18} />
            </span>
            <span className="shortcut-text">{DESCRIPTIONS[item.label]}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// Participant: upcoming places, then open events to join.
function ParticipantBoard() {
  const regs = useApi(() => registrationsApi.mine());
  const open = useApi(() => eventsApi.browse({ pageSize: 6 }));
  const mine = (regs.data?.registrations ?? []).filter(isActiveRegistration);
  const upcoming = mine
    .filter((r) => new Date(r.event.endsAt ?? r.event.startsAt) >= new Date())
    .sort((a, b) => new Date(a.event.startsAt) - new Date(b.event.startsAt));
  const joined = new Set(mine.map((r) => r.event.id));
  const suggestions = (open.data?.events ?? []).filter((e) => !joined.has(e.id) && e.registrationOpen && e.entriesLeft > 0).slice(0, 3);

  return (
    <>
      {regs.data && (
        <dl className="stats">
          <StatTile label="Confirmed places" value={mine.filter((r) => r.status === 'confirmed').length} icon="ticket" tone="lime" />
          <StatTile label="Waiting for payment" value={mine.filter((r) => r.status === 'pending_payment').length} icon="card" tone="amber" />
          <StatTile label="Coming up" value={upcoming.length} icon="calendar" tone="cyan" />
        </dl>
      )}

      <section aria-labelledby="upcoming-title" className="dash-section">
        <div className="list-head">
          <h2 id="upcoming-title" className="section-title">
            Your upcoming events
          </h2>
          <Link to="/participant/registrations" className="link-quiet">
            All registrations
          </Link>
        </div>
        {regs.data && upcoming.length === 0 && (
          <div className="empty empty-box">
            No upcoming events yet. <Link to="/events">Find a hackathon or contest</Link> to join.
          </div>
        )}
        <ul className="mini-events">
          {upcoming.slice(0, 4).map((r) => (
            <li key={r.id}>
              <Link to={r.status === 'pending_payment' ? `/payments/registrations/${r.id}` : `/events/${r.event.id}`} className="mini-event">
                <EventArt event={r.event} size="thumb" />
                <span className="mini-event-text">
                  <strong>{r.event.title}</strong>
                  <span>
                    {formatDay(r.event.startsAt)} · {formatTime(r.event.startsAt)}
                  </span>
                  {r.status === 'pending_payment' && r.holdExpiresAt && <span className="warn-text">{timeLeft(r.holdExpiresAt)} left to pay</span>}
                </span>
                <span className={`badge badge-reg-${r.status}`}>{REGISTRATION_STATUS[r.status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {suggestions.length > 0 && (
        <section aria-labelledby="suggest-title" className="dash-section">
          <div className="list-head">
            <h2 id="suggest-title" className="section-title">
              Open for registration
            </h2>
            <Link to="/events" className="link-quiet">
              Browse all
            </Link>
          </div>
          <div className="event-grid">
            {suggestions.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// Organizer (and admin): their events by status, with links to manage them.
function OrganizerBoard() {
  const mine = useApi(() => eventsApi.mine());
  const events = mine.data?.events ?? [];
  const count = (status) => events.filter((e) => e.status === status).length;
  const active = events
    .filter((e) => e.status === 'draft' || e.status === 'published' || e.status === 'ongoing')
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

  if (!mine.data) return null;
  return (
    <>
      <dl className="stats">
        <StatTile label="Your events" value={events.length} icon="star" />
        <StatTile label="Open for entries" value={count('published')} icon="ticket" tone="lime" />
        <StatTile label="Happening now" value={count('ongoing')} icon="activity" tone="pink" />
        <StatTile label="Drafts" value={count('draft')} icon="grid" tone="amber" />
      </dl>
      <section aria-labelledby="org-events-title" className="dash-section">
        <div className="list-head">
          <h2 id="org-events-title" className="section-title">
            Events to look after
          </h2>
          <Link to="/organizer/events" className="link-quiet">
            All events
          </Link>
        </div>
        {active.length === 0 && (
          <div className="empty empty-box">Nothing running yet. Create an event and publish it when it is ready.</div>
        )}
        <ul className="mini-events">
          {active.slice(0, 6).map((e) => (
            <li key={e.id}>
              <Link to={`/organizer/events/${e.id}`} className="mini-event" aria-label={`Manage ${e.title}`}>
                <EventArt event={e} size="thumb" />
                <span className="mini-event-text">
                  <strong>{e.title}</strong>
                  <span>
                    {formatDay(e.startsAt)} · {formatTime(e.startsAt)}
                  </span>
                </span>
                <StatusBadge status={e.status} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

// Judge: the rounds they are assigned to score, soonest first.
function JudgeBoard() {
  const rounds = useApi(() => judgingApi.myRounds());
  const list = [...(rounds.data?.rounds ?? [])].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  if (!rounds.data) return null;
  return (
    <>
      <dl className="stats">
        <StatTile label="Rounds assigned" value={list.length} icon="gavel" />
        <StatTile label="Events" value={new Set(list.map((r) => r.event.id)).size} icon="star" tone="cyan" />
      </dl>
      <section aria-labelledby="judge-rounds-title" className="dash-section">
        <div className="list-head">
          <h2 id="judge-rounds-title" className="section-title">
            Rounds to score
          </h2>
          <Link to="/judge/scoring" className="link-quiet">
            Open scoring
          </Link>
        </div>
        {list.length === 0 && <div className="empty empty-box">No rounds assigned yet. The organizer adds you to a round.</div>}
        <ul className="mini-events">
          {list.slice(0, 6).map((r) => (
            <li key={r.id}>
              <Link to="/judge/scoring" className="mini-event">
                <EventArt event={r.event} size="thumb" />
                <span className="mini-event-text">
                  <strong>{r.event.title}</strong>
                  <span>
                    {r.name} · {formatDay(r.startsAt)}, {formatTime(r.startsAt)}
                  </span>
                </span>
                <Icon name="chevronRight" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

// Admin and sponsor: what is open on Eventide right now.
function OpenEventsBoard({ title }) {
  const open = useApi(() => eventsApi.browse({ pageSize: 6 }));
  const events = open.data?.events ?? [];
  if (!open.data || events.length === 0) return null;
  return (
    <section aria-labelledby="open-events-title" className="dash-section">
      <div className="list-head">
        <h2 id="open-events-title" className="section-title">
          {title}
        </h2>
        <Link to="/events" className="link-quiet">
          Browse all
        </Link>
      </div>
      <div className="event-grid">
        {events.slice(0, 3).map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { user, dashboard } = useAuth();
  const menu = dashboard?.menu ?? [];
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const hasChats = CHAT_ROLES.includes(user.role);

  return (
    <div className={hasChats ? 'dash dash-with-side' : 'dash'}>
      <div className="dash-main">
        <div className="page-head dash-hello">
          <div>
            <p className="eyebrow-small">{today}</p>
            <h1>Welcome, {firstNameOf(user)}</h1>
            {dashboard?.title && <p className="page-sub">{dashboard.title}</p>}
          </div>
        </div>

        {user.role === 'participant' && <ParticipantBoard />}
        {user.role === 'organizer' && <OrganizerBoard />}
        {user.role === 'judge' && <JudgeBoard />}
        {user.role === 'admin' && <OpenEventsBoard title="Live on Eventide" />}
        {user.role === 'sponsor' && <OpenEventsBoard title="Events you can back" />}

        <Shortcuts menu={menu} />
      </div>
      {hasChats && <ChatsPanel userId={user.id} />}
    </div>
  );
}
