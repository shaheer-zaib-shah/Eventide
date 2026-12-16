// Landing page of every role (Module 10). The figures come from the server's
// GET /api/dashboard, built for this user only from their role's widgets, and
// reload live when anything of theirs changes. Look: Fahad's dashboard design
// (greeting, stat tiles, event rows, chats on the right).
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { dashboardApi, eventsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { ChatsPanel } from '../components/ChatsPanel';
import { EventArt, EventCard } from '../components/EventCard';
import { StatusBadge } from '../components/eventUi';
import { BarList } from '../components/BarList';
import { ErrorAlert } from '../components/ui';
import { Icon, iconForPath } from '../components/icons';
import { formatDay, formatMoment, formatTime, money, moneyTotal, REGISTRATION_STATUS, timeLeft } from '../lib/eventFormat';
import { ROOM_TYPE_LABEL, STAY_STATUS } from '../lib/stayFormat';
import { SPONSORSHIP_STATUS } from '../lib/sponsorFormat';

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
const ROLE_PLURAL = { participant: 'Participants', organizer: 'Organizers', judge: 'Judges', sponsor: 'Sponsors', admin: 'Admins' };

function firstNameOf(user) {
  return user.role === 'admin' ? 'Admin' : user.fullName.replace(/^Dr\.?\s+/i, '').split(' ')[0];
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function StatTile({ label, value, note, icon, tone = 'accent' }) {
  return (
    <div className={`stat stat-${tone}`}>
      <dt>
        <span className="stat-icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        {label}
      </dt>
      <dd>{value ?? '–'}</dd>
      {note && <dd className="stat-note">{note}</dd>}
    </div>
  );
}

function Section({ id, title, link, children }) {
  return (
    <section aria-labelledby={id} className="dash-section">
      <div className="list-head">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {link && (
          <Link to={link.to} className="link-quiet">
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function ChartCard({ id, title, note, bars }) {
  if (bars.length === 0) return null;
  return (
    <section aria-labelledby={id} className="card dash-chart">
      <h2 id={id} className="section-title">
        {title}
      </h2>
      <p className="field-hint">{note}</p>
      <BarList label={title} bars={bars} />
    </section>
  );
}

function Notifications({ data }) {
  return (
    <Section id="notes-title" title="Notifications">
      {data.latest.length === 0 && <div className="empty empty-box">Nothing new. Updates about your events appear here.</div>}
      <ul className="dash-feed">
        {data.latest.map((n) => (
          <li key={n.id} className={n.read ? undefined : 'is-unread'}>
            {n.link ? <Link to={n.link}>{n.title}</Link> : <strong>{n.title}</strong>}
            <span>{formatMoment(n.createdAt)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// Things waiting on an organizer or the Admin; each one links to where it is done.
function Attention({ items }) {
  const due = items.filter((i) => i.count > 0);
  return (
    <Section id="todo-title" title="Needs your attention">
      {due.length === 0 && <div className="empty empty-box">Nothing needs you right now.</div>}
      <ul className="dash-feed">
        {due.map((i) => (
          <li key={i.to + i.text}>
            <Link to={i.to}>{i.text}</Link>
            <span>{i.where}</span>
          </li>
        ))}
      </ul>
    </Section>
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

// Open events the user can still join or back (Fahad's suggestion cards).
function OpenEvents({ title, skip = new Set() }) {
  const open = useApi(() => eventsApi.browse({ pageSize: 6 }));
  const events = (open.data?.events ?? []).filter((e) => !skip.has(e.id) && e.registrationOpen && e.entriesLeft > 0).slice(0, 3);
  if (events.length === 0) return null;
  return (
    <Section id="open-events-title" title={title} link={{ to: '/events', label: 'Browse all' }}>
      <div className="event-grid">
        {events.map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </div>
    </Section>
  );
}

function EventRow({ event, to, label, line, badge }) {
  return (
    <li>
      <Link to={to} className="mini-event" aria-label={label}>
        <EventArt event={event} size="thumb" />
        <span className="mini-event-text">
          <strong>{event.title}</strong>
          <span>{line}</span>
        </span>
        {badge}
      </Link>
    </li>
  );
}

// ---- participant (S2) -------------------------------------------------------

function ParticipantBoard({ w }) {
  const s = w.participantSummary;
  const stay = s.stay;
  const joined = new Set(w.upcomingRounds.map((r) => r.event.id));
  return (
    <>
      <dl className="stats">
        <StatTile label="Confirmed places" value={s.confirmed} icon="ticket" tone="lime" />
        <StatTile
          label="Waiting for payment"
          value={s.pendingPayment}
          note={s.nextHoldEndsAt ? `${timeLeft(s.nextHoldEndsAt)} left to pay` : s.paymentsUnderReview ? `${plural(s.paymentsUnderReview, 'payment')} being checked` : null}
          icon="card"
          tone="amber"
        />
        <StatTile
          label="Room"
          value={stay ? (stay.roomName ?? STAY_STATUS[stay.status].label) : 'None'}
          note={stay ? `${ROOM_TYPE_LABEL[stay.roomType]} · ${formatDay(stay.checkIn)}` : 'Ask for one under Accommodation'}
          icon="building"
          tone="cyan"
        />
        <StatTile label="Unread chat" value={s.unreadChat.messages} note={s.unreadChat.chats ? `in ${plural(s.unreadChat.chats, 'event chat')}` : null} icon="chat" tone="pink" />
      </dl>

      <Section id="upcoming-title" title="Your upcoming rounds" link={{ to: '/participant/registrations', label: 'All registrations' }}>
        {w.upcomingRounds.length === 0 ? (
          <div className="empty empty-box">
            No upcoming rounds yet. <Link to="/events">Find a hackathon or contest</Link> to join.
          </div>
        ) : (
          <div className="table-box">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Round</th>
                  <th scope="col">Venue</th>
                  <th scope="col">Time</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {w.upcomingRounds.map((r) => (
                  <tr key={`${r.registrationId}-${r.round.id}`}>
                    <td>
                      <Link to={r.status === 'pending_payment' ? `/payments/registrations/${r.registrationId}` : `/events/${r.event.id}`} className="cell-name">
                        {r.event.title}
                      </Link>
                      {r.teamName && <div className="cell-sub">Team {r.teamName}</div>}
                    </td>
                    <td>{r.round.name}</td>
                    <td>{r.round.venue}</td>
                    <td>
                      {formatDay(r.round.startsAt)}, {formatTime(r.round.startsAt)}
                    </td>
                    <td>
                      <span className={`badge badge-reg-${r.status}`}>{r.paymentUnderReview ? 'Payment sent' : REGISTRATION_STATUS[r.status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <ChartCard
        id="scores-title"
        title="Your scores"
        note="Average judge score out of 10 in each round whose results are published."
        bars={w.myResults.map((r) => ({ label: `${r.event.title} · ${r.round.name}`, value: r.score, max: 10, text: `${r.score} · ${r.rank} of ${r.ranked}` }))}
      />
      <Notifications data={w.notifications} />
      <OpenEvents title="Open for registration" skip={joined} />
    </>
  );
}

// ---- organizer --------------------------------------------------------------

function OrganizerBoard({ w }) {
  const s = w.organizerSummary;
  const events = w.organizerEvents;
  return (
    <>
      <dl className="stats">
        <StatTile label="Your events" value={s.events} note={`${s.ongoing} happening now · ${plural(s.drafts, 'draft')}`} icon="star" />
        <StatTile label="Confirmed entries" value={s.confirmedEntries} note={`in ${plural(s.open, 'open event')}`} icon="ticket" tone="lime" />
        <StatTile label="Payments to verify" value={s.paymentsToVerify} note={s.oldestPendingAt ? `oldest ${formatMoment(s.oldestPendingAt)}` : null} icon="card" tone="amber" />
        <StatTile label="Income verified" value={moneyTotal(s.incomeVerified)} note={`${moneyTotal(s.incomePending)} pending`} icon="activity" tone="cyan" />
      </dl>
      <Attention
        items={[
          { count: s.paymentsToVerify, text: `${plural(s.paymentsToVerify, 'payment')} to verify`, to: '/organizer/payments', where: 'Verify payments' },
          { count: s.roundsWithoutJudge, text: `${plural(s.roundsWithoutJudge, 'round')} with no judge yet`, to: '/organizer/judges', where: 'Judges' },
          { count: s.guestsArrivingToday, text: `${plural(s.guestsArrivingToday, 'hostel guest')} arriving today`, to: '/organizer/accommodation', where: 'Guests' },
        ]}
      />
      <Section id="org-events-title" title="Events to look after" link={{ to: '/organizer/events', label: 'All events' }}>
        {events.length === 0 && <div className="empty empty-box">Nothing running yet. Create an event and publish it when it is ready.</div>}
        <ul className="mini-events">
          {events.map((e) => (
            <EventRow
              key={e.id}
              event={e}
              to={`/organizer/events/${e.id}`}
              label={`Manage ${e.title}`}
              line={`${formatDay(e.startsAt)} · ${formatTime(e.startsAt)} · ${e.status === 'draft' ? 'not published' : `${e.entriesLeft} of ${e.maxEntries} places left`}`}
              badge={<StatusBadge status={e.status} />}
            />
          ))}
        </ul>
      </Section>
      <ChartCard
        id="seats-title"
        title="Seats filled per event"
        note="Confirmed entries against each event's limit."
        bars={events.filter((e) => e.status !== 'draft').map((e) => ({ label: e.title, value: e.confirmed, max: e.maxEntries, text: `${e.confirmed} of ${e.maxEntries}` }))}
      />
    </>
  );
}

// ---- judge ------------------------------------------------------------------

function JudgeBoard({ w }) {
  const rounds = w.judgeRounds;
  const open = rounds.filter((r) => !r.round.resultsPublished);
  const toScore = open.reduce((sum, r) => sum + Math.max(r.entries - r.scored, 0), 0);
  const done = rounds.reduce((sum, r) => sum + r.scored, 0);
  return (
    <>
      <dl className="stats">
        <StatTile label="Rounds assigned" value={rounds.length} note={`in ${plural(new Set(rounds.map((r) => r.event.id)).size, 'event')}`} icon="gavel" />
        <StatTile label="Entries to score" value={toScore} note="in rounds still open" icon="star" tone="amber" />
        <StatTile label="Score sheets done" value={done} icon="ticket" tone="lime" />
      </dl>
      <Section id="judge-rounds-title" title="Rounds to score" link={{ to: '/judge/scoring', label: 'Open scoring' }}>
        {open.length === 0 && <div className="empty empty-box">No rounds to score. The organizer adds you to a round.</div>}
        <ul className="mini-events">
          {open.map((r) => (
            <EventRow
              key={r.round.id}
              event={r.event}
              to="/judge/scoring"
              label={`Score ${r.event.title}, ${r.round.name}`}
              line={`${r.round.name} · ${r.round.venue} · ${formatDay(r.round.startsAt)}, ${formatTime(r.round.startsAt)}`}
              badge={<span className="badge badge-reg-pending_payment">{`${r.scored} of ${r.entries} scored`}</span>}
            />
          ))}
        </ul>
      </Section>
      <ChartCard
        id="progress-title"
        title="Scoring progress"
        note="Score sheets you completed in each round."
        bars={rounds.filter((r) => r.entries > 0).map((r) => ({ label: `${r.event.title} · ${r.round.name}`, value: r.scored, max: r.entries, text: `${r.scored} of ${r.entries}` }))}
      />
      <Notifications data={w.notifications} />
    </>
  );
}

// ---- sponsor ----------------------------------------------------------------

function SponsorBoard({ w }) {
  const list = w.sponsorships;
  const active = list.filter((s) => s.status === 'active');
  const unpaid = list.filter((s) => s.status === 'pending_payment');
  const delivered = active.reduce((sum, s) => sum + s.delivered, 0);
  const promised = active.reduce((sum, s) => sum + s.deliverables, 0);
  return (
    <>
      <dl className="stats">
        <StatTile label="Active sponsorships" value={active.length} icon="star" tone="lime" />
        <StatTile label="Waiting for payment" value={unpaid.length} note={unpaid.length ? money(unpaid.reduce((sum, s) => sum + s.price, 0)) : null} icon="card" tone="amber" />
        <StatTile label="Deliverables done" value={`${delivered} of ${promised}`} note="across active sponsorships" icon="ticket" tone="cyan" />
      </dl>
      <Section id="sponsorships-title" title="Your sponsorships" link={{ to: '/sponsor/deliverables', label: 'Deliverables' }}>
        {list.length === 0 && (
          <div className="empty empty-box">
            No sponsorships yet. <Link to="/sponsor/packages">See the packages</Link> to back an event.
          </div>
        )}
        <ul className="mini-events">
          {list.map((s) => (
            <EventRow
              key={s.id}
              event={s.event}
              to={s.status === 'pending_payment' ? `/payments/sponsorships/${s.id}` : '/sponsor/deliverables'}
              label={`${s.packageName} sponsorship of ${s.event.title}`}
              line={`${s.packageName} · ${money(s.price)}`}
              badge={<span className={`badge ${SPONSORSHIP_STATUS[s.status].badge}`}>{SPONSORSHIP_STATUS[s.status].label}</span>}
            />
          ))}
        </ul>
      </Section>
      <ChartCard
        id="deliver-title"
        title="Deliverables done"
        note="Delivered items out of what each package promises."
        bars={active.map((s) => ({ label: `${s.event.title} · ${s.packageName}`, value: s.delivered, max: s.deliverables, text: `${s.delivered} of ${s.deliverables}` }))}
      />
      <Notifications data={w.notifications} />
      <OpenEvents title="Events you can back" />
    </>
  );
}

// ---- admin ------------------------------------------------------------------

function AdminBoard({ w }) {
  const s = w.adminSummary;
  const participants = s.accountsByRole.find((r) => r.role === 'participant')?.count ?? 0;
  const most = Math.max(...s.accountsByRole.map((r) => r.count), 1);
  return (
    <>
      <dl className="stats">
        <StatTile label="Accounts" value={s.accounts} note={`${participants} participants`} icon="users" />
        <StatTile label="Events live" value={s.eventsLive} note={`${s.eventsOngoing} happening now`} icon="star" tone="lime" />
        <StatTile label="Stay payments to verify" value={s.stayPaymentsToVerify} note="hostel" icon="card" tone="amber" />
        <StatTile label="Hostel tonight" value={`${s.hostelTonight.guests} of ${s.hostelTonight.places}`} note="places taken" icon="building" tone="cyan" />
      </dl>
      <Attention
        items={[
          { count: s.stayPaymentsToVerify, text: `${plural(s.stayPaymentsToVerify, 'stay payment')} to verify`, to: '/admin/payments', where: 'Payments' },
          { count: s.waitlisted, text: `${plural(s.waitlisted, 'wait-listed guest')} need a room`, to: '/admin/hostel', where: 'Hostel' },
          { count: s.refundsPending, text: `${plural(s.refundsPending, 'refund')} to send back`, to: '/admin/payments', where: 'Payments' },
        ]}
      />
      <Section id="live-title" title="Live on Eventide" link={{ to: '/reports', label: 'Reports' }}>
        {w.liveEvents.length === 0 && <div className="empty empty-box">No event is open or running right now.</div>}
        <ul className="mini-events">
          {w.liveEvents.map((e) => (
            <EventRow
              key={e.id}
              event={e}
              to={`/events/${e.id}`}
              label={e.title}
              line={`${e.organizer} · ${formatDay(e.startsAt)} · ${e.confirmed} of ${e.maxEntries} confirmed`}
              badge={<StatusBadge status={e.status} />}
            />
          ))}
        </ul>
      </Section>
      <ChartCard
        id="roles-title"
        title="Accounts by role"
        note="Active accounts."
        bars={s.accountsByRole.map((r) => ({ label: ROLE_PLURAL[r.role], value: r.count, max: most, text: String(r.count) }))}
      />
    </>
  );
}

const BOARDS = { participant: ParticipantBoard, organizer: OrganizerBoard, judge: JudgeBoard, sponsor: SponsorBoard, admin: AdminBoard };

export function HomePage() {
  const { user, dashboard: menuInfo } = useAuth();
  const { data, error, reload } = useApi(() => dashboardApi.get());
  useLiveRefresh(user.role === 'admin' ? [`user:${user.id}`, 'hostel:1'] : [`user:${user.id}`], reload);
  const menu = menuInfo?.menu ?? [];
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const hasChats = CHAT_ROLES.includes(user.role);
  const dash = data?.dashboard;
  const Board = dash ? BOARDS[dash.role] : null;

  return (
    <div className={hasChats ? 'dash dash-with-side' : 'dash'}>
      <div className="dash-main">
        <div className="page-head dash-hello">
          <div>
            <p className="eyebrow-small">{today}</p>
            <h1>Welcome, {firstNameOf(user)}</h1>
            {menuInfo?.title && <p className="page-sub">{menuInfo.title}</p>}
          </div>
        </div>
        <ErrorAlert error={error} />
        {!dash && !error && <p role="status">Loading your dashboard…</p>}
        {Board && <Board w={dash.widgets} />}
        <Shortcuts menu={menu} />
      </div>
      {hasChats && <ChatsPanel userId={user.id} />}
    </div>
  );
}
