// Right-hand panel of the dashboard: the event chats the user belongs to,
// with unread counts, like a contacts list. Hidden when the user has no chat
// or the list cannot be loaded.
import { Link } from 'react-router';
import { chatApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { eventArt } from '../lib/eventArt';
import { Icon } from './icons';

const STATUS_NOTE = {
  published: 'Upcoming',
  ongoing: 'Happening now',
  completed: 'Finished · read only',
  cancelled: 'Cancelled · read only',
};

export function ChatsPanel({ userId }) {
  const { data, error, reload } = useApi(() => chatApi.chats(), userId);
  useLiveRefresh([`user:${userId}`], reload);
  const chats = data?.chats ?? [];

  return (
    <aside className="side-panel glass" aria-labelledby="chats-panel-title">
      <div className="side-panel-head">
        <h2 id="chats-panel-title">Event chats</h2>
        <Link to="/chat" className="link-quiet">
          Open all
        </Link>
      </div>
      {error && <p className="side-empty">Chats could not be loaded.</p>}
      {!error && data && chats.length === 0 && (
        <p className="side-empty">You join an event&apos;s chat once your place is confirmed.</p>
      )}
      <ul className="side-list">
        {chats.slice(0, 6).map((c) => {
          const art = eventArt(c);
          return (
            <li key={c.eventId}>
              <Link to={`/chat/${c.eventId}`} className="side-item">
                <span className="side-icon" style={{ background: `linear-gradient(135deg, ${art.colours[0]}, ${art.colours[1]})` }} aria-hidden="true">
                  <Icon name={art.icon} size={18} />
                </span>
                <span className="side-text">
                  <strong>{c.title}</strong>
                  <span>{STATUS_NOTE[c.status] ?? c.status}</span>
                </span>
                {c.unread > 0 && (
                  <span className="unread-badge" aria-label={`${c.unread} unread`}>
                    {c.unread}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
