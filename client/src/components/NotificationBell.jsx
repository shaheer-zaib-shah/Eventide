// The bell in the top bar (FR-LIVE-03): unread count, the latest
// notifications, mark one or all as read. New ones arrive on user:{id}.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { notificationsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';

function timeAgo(iso, now = Date.now()) {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function NotificationBell({ userId }) {
  const feed = useApi(() => notificationsApi.list(), userId);
  const { reload, setData } = feed;
  useLiveRefresh([`user:${userId}`], reload);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const data = feed.data;
  const unread = data?.unread ?? 0;

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const update = (promise) => promise.then(setData).catch(() => {});

  return (
    <div className="bell" ref={boxRef}>
      <button type="button" className="bell-button" aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen((o) => !o)}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M5 8a5 5 0 0110 0v4l1.5 2.5h-13L5 12V8z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M8 17a2 2 0 004 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span className="bell-count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section className="bell-panel" aria-label="Notifications">
          <div className="bell-head">
            <h2>Notifications</h2>
            {unread > 0 && (
              <button type="button" className="bell-read-all" onClick={() => update(notificationsApi.markAllRead())}>
                Mark all as read
              </button>
            )}
          </div>
          {data?.notifications.length === 0 && <p className="bell-empty">Nothing yet. Payment, registration, schedule and results updates show up here.</p>}
          <ul className="bell-list">
            {data?.notifications.map((n) => (
              <li key={n.id} className={n.read ? '' : 'is-unread'}>
                <span className="bell-dot" aria-hidden="true" />
                <Link
                  to={n.link ?? '#'}
                  onClick={() => {
                    if (!n.read) update(notificationsApi.markRead(n.id));
                    setOpen(false);
                  }}
                >
                  <span className="bell-title">
                    {n.title}
                    {!n.read && <span className="visually-hidden"> (unread)</span>}
                  </span>
                  {n.body && <span className="bell-body">{n.body}</span>}
                  <span className="bell-time">{timeAgo(n.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
