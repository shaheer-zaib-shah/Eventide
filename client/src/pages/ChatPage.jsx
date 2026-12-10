// Event chat (S6, UC-11, UC-12, FR-CHAT-01..10). Left: the user's event chats
// with unread counts. Middle: the messages, newest at the bottom, older ones on
// "Load older messages", and the send box. Right: who is in the chat.
// New and removed messages arrive live on chat:{eventId}; unread counts
// update live for every chat in the list (FR-CHAT-03, FR-CHAT-10).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { chatApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { Avatar, ErrorAlert } from '../components/ui';
import { Icon } from '../components/icons';
import { eventArt } from '../lib/eventArt';

// Round event badge in the chat list and thread header, coloured by event kind.
function ChatBadge({ title, size = 40 }) {
  const art = eventArt({ title });
  return (
    <span
      className="side-icon"
      aria-hidden="true"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${art.colours[0]}, ${art.colours[1]})` }}
    >
      <Icon name={art.icon} size={Math.round(size * 0.42)} />
    </span>
  );
}
import { chatTime, mergeMessages, MAX_MESSAGE } from '../lib/chatFormat';
import { useLiveRefresh } from '../live/useLive';
import { LiveBadge } from '../components/LiveBadge';

function ChatList({ chats, currentId }) {
  if (chats.length === 0) {
    return <p className="cell-sub">No event chats yet. A chat opens for each event you are confirmed in.</p>;
  }
  return (
    <ul className="chat-list">
      {chats.map((c) => {
        const current = c.eventId === currentId;
        return (
          <li key={c.eventId}>
            <Link to={`/chat/${c.eventId}`} className={`chat-list-item${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined}>
              <ChatBadge title={c.title} />
              <span className="chat-list-text">
                <span className="cell-name">{c.title}</span>
                <span className="cell-sub">{c.status === 'completed' || c.status === 'cancelled' ? 'Read-only' : c.status === 'ongoing' ? 'Happening now' : 'Upcoming'}</span>
              </span>
              {c.unread > 0 && !current && (
                <span className="unread-badge" aria-label={`${c.unread} unread`}>
                  {c.unread}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Message({ m, canModerate, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  if (m.deleted) {
    return (
      <article className="chat-msg chat-msg-removed">
        <span>Message removed</span>
        <span className="chat-msg-meta">{chatTime(m.sentAt)}</span>
      </article>
    );
  }
  const canDelete = m.mine || canModerate;
  return (
    <article className={`chat-msg${m.mine ? ' chat-msg-mine' : ''}`}>
      <div className="chat-msg-meta">
        {!m.mine && <Avatar name={m.sender.name} size={22} />}
        <strong>{m.mine ? 'You' : m.sender.name}</strong>
        {m.sender.badge && <span className={`role-badge role-${m.sender.badge.toLowerCase()}`}>{m.sender.badge}</span>}
        {m.sender.teamName && <span>· {m.sender.teamName}</span>}
        <span>· {chatTime(m.sentAt)}</span>
      </div>
      <p className="chat-msg-body">{m.body}</p>
      {canDelete && !confirming && (
        <button type="button" className="chat-delete" onClick={() => setConfirming(true)} aria-label={`Delete message from ${m.mine ? 'you' : m.sender.name}`}>
          Delete
        </button>
      )}
      {confirming && (
        <div role="alertdialog" aria-label="Remove message" className="chat-confirm">
          <span>Remove this message for everyone?</span>
          <button type="button" className="btn btn-danger btn-small" onClick={() => onDelete(m.id).finally(() => setConfirming(false))}>
            Remove
          </button>
          <button type="button" className="btn btn-plain btn-small" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </div>
      )}
    </article>
  );
}

function SendBox({ eventId, onSent }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const waiting = waitSeconds > 0;

  // After a 429 the Send button stays off for the seconds the server names (SDS 7.5).
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setWaitSeconds(0), waitSeconds * 1000);
    return () => clearTimeout(timer);
  }, [waiting, waitSeconds]);

  async function submit(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) {
      setError('Type a message before sending.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const { message } = await chatApi.send(eventId, body);
      setText('');
      onSent(message);
    } catch (err) {
      if (err.status === 429) setWaitSeconds(err.details?.retryAfterSeconds ?? 5);
      setError(err.status === 429 ? 'You are sending messages too fast. Wait a few seconds and try again.' : err.message);
      if (err.status === 422) onSent(null);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="chat-send" onSubmit={submit} noValidate>
      {error && (
        <div role="alert" className="alert alert-warn chat-send-alert">
          {error}
        </div>
      )}
      <div className="chat-send-field">
        <label htmlFor="chat-message" className="visually-hidden">
          Message
        </label>
        <textarea id="chat-message" rows={2} maxLength={MAX_MESSAGE} value={text} placeholder={`Type a message (max ${MAX_MESSAGE} characters)`} onChange={(e) => setText(e.target.value)} />
        <span className="cell-sub chat-count">
          {text.length} / {MAX_MESSAGE}
        </span>
      </div>
      <button type="submit" className="btn btn-primary" disabled={sending || waiting}>
        Send
      </button>
    </form>
  );
}

function Members({ eventId }) {
  const { data } = useApi(() => chatApi.members(eventId), eventId);
  if (!data) return null;
  const { organizers, judges, participants } = data.members;
  const total = organizers.length + judges.length + participants.length;
  const group = (name, people) =>
    people.length > 0 && (
      <div className="chat-member-group">
        <h3>{name}</h3>
        <ul>
          {people.map((p) => (
            <li key={p.id}>
              {p.name}
              {p.teamName && <span className="cell-sub"> · {p.teamName}</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <aside className="chat-members" aria-labelledby="members-h">
      <h2 id="members-h">Members ({total})</h2>
      {group('Organizer', organizers)}
      {group('Judges', judges)}
      {group(`Participants (${participants.length})`, participants)}
    </aside>
  );
}

function Thread({ eventId, onActivity }) {
  const latest = useApi(() => chatApi.messages(eventId), eventId);
  const { reload, setData } = latest;
  const liveStatus = useLiveRefresh([`chat:${eventId}`], reload);
  const [older, setOlder] = useState({ messages: [], hasMore: null });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState(null);
  const logRef = useRef(null);

  const data = latest.data;
  const messages = mergeMessages(older.messages, data?.messages ?? []);
  const hasMore = older.hasMore ?? data?.hasMore ?? false;
  const lastId = data?.messages.at(-1)?.id ?? null;

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lastId]);

  if (latest.error) {
    const notMember = latest.error.status === 403;
    return (
      <div className="chat-empty">
        <strong>{latest.error.message}</strong>
        {notMember && (
          <p>
            If you registered, the chat opens once your payment is verified. <Link to="/participant/registrations">See my registrations</Link>
          </p>
        )}
      </div>
    );
  }
  if (!data) return <p className="chat-empty">Loading messages…</p>;

  async function loadOlder() {
    setLoadingOlder(true);
    try {
      const page = await chatApi.messages(eventId, messages[0].id);
      setOlder((o) => ({ messages: [...page.messages, ...o.messages], hasMore: page.hasMore }));
    } catch (err) {
      setError(err);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function remove(id) {
    setError(null);
    try {
      const { message } = await chatApi.remove(id);
      const swap = (list) => list.map((m) => (m.id === id ? message : m));
      setData((d) => d && { ...d, messages: swap(d.messages) });
      setOlder((o) => ({ ...o, messages: swap(o.messages) }));
    } catch (err) {
      setError(err);
    }
  }

  function sent(message) {
    if (message) setData((d) => d && { ...d, messages: [...d.messages, message] });
    reload();
    onActivity();
  }

  const { chat } = data;
  return (
    <>
      <div className="chat-head">
        <div className="chat-head-title">
          <ChatBadge title={chat.event.title} size={44} />
          <div>
            <h2 id="thread-h">{chat.event.title}</h2>
            <span className="cell-sub">Participants, organizer and judges</span>
          </div>
        </div>
        {chat.readOnly ? <span className="badge badge-completed">Read-only</span> : <LiveBadge status={liveStatus} />}
      </div>
      <ErrorAlert error={error} />
      <div className="chat-log" role="log" aria-label="Messages" ref={logRef}>
        {hasMore && (
          <button type="button" className="btn btn-plain btn-small chat-older" onClick={loadOlder} disabled={loadingOlder}>
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        )}
        {messages.length === 0 && <p className="cell-sub chat-empty">No messages yet. Say hello.</p>}
        {messages.map((m) => (
          <Message key={m.id} m={m} canModerate={chat.canModerate} onDelete={remove} />
        ))}
      </div>
      {chat.readOnly ? (
        <div role="status" className="chat-readonly">
          <strong>This chat is read-only.</strong> The event is {chat.event.status}; the history stays here for members.
        </div>
      ) : (
        <SendBox eventId={eventId} onSent={sent} />
      )}
    </>
  );
}

export function ChatPage() {
  const params = useParams();
  const navigate = useNavigate();
  const list = useApi(() => chatApi.chats());
  const chats = list.data?.chats ?? [];
  useLiveRefresh(chats.slice(0, 20).map((c) => `chat:${c.eventId}`), list.reload);
  const firstChatId = chats[0]?.eventId ?? null;
  const eventId = params.eventId ? Number(params.eventId) : null;

  // With no chat chosen, open the first one.
  useEffect(() => {
    if (eventId === null && firstChatId !== null) navigate(`/chat/${firstChatId}`, { replace: true });
  }, [eventId, firstChatId, navigate]);

  return (
    <div className="chat-page">
      <section className="chat-sidebar" aria-labelledby="chats-h">
        <h1 id="chats-h">Event chat</h1>
        <ErrorAlert error={list.error} />
        {list.data && <ChatList chats={chats} currentId={eventId} />}
      </section>
      <section className="chat-thread" aria-labelledby="thread-h">
        {eventId ? <Thread key={eventId} eventId={eventId} onActivity={list.reload} /> : <p className="chat-empty">Pick a chat on the left.</p>}
      </section>
      {eventId && <Members key={eventId} eventId={eventId} />}
    </div>
  );
}
