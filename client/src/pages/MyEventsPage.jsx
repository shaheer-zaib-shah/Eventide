// Organizer: own events in every status (the Admin sees everyone's).
import { useState } from 'react';
import { Link } from 'react-router';
import { eventsApi } from '../api/eventsApi';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { PlusIcon, StatusBadge } from '../components/eventUi';
import { ErrorAlert } from '../components/ui';
import { CATEGORY_LABEL, STATUS_LABEL, entryText, formatRange } from '../lib/eventFormat';

const TABS = ['', 'draft', 'published', 'ongoing', 'completed', 'cancelled'];

export function MyEventsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('');
  const { data, error, loading } = useApi(() => eventsApi.mine());
  const events = (data?.events ?? []).filter((e) => !tab || e.status === tab);
  const isAdmin = user.role === 'admin';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isAdmin ? 'All events' : 'My events'}</h1>
          <p className="page-sub">Drafts are only visible to {isAdmin ? 'their organizer and you' : 'you'} until they are published.</p>
        </div>
        {!isAdmin && (
          <Link to="/organizer/events/new" className="btn btn-primary">
            <PlusIcon />
            Create event
          </Link>
        )}
      </div>

      <div role="group" aria-label="Filter by status" className="chips">
        {TABS.map((status) => (
          <button key={status || 'all'} type="button" className="chip" aria-pressed={tab === status} onClick={() => setTab(status)}>
            {status ? (status === 'draft' ? 'Drafts' : STATUS_LABEL[status]) : 'All'}
          </button>
        ))}
      </div>

      <ErrorAlert error={error} />

      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">When</th>
              <th scope="col">Status</th>
              <th scope="col">Places</th>
              <th scope="col" className="num">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td>
                  <div className="cell-name">{e.title}</div>
                  <div className="cell-sub">
                    {CATEGORY_LABEL[e.category]} · {entryText(e)}
                    {isAdmin && ` · ${e.organizer.name}`}
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-soft)' }}>{formatRange(e.startsAt, e.endsAt)}</td>
                <td>
                  <StatusBadge status={e.status} />
                </td>
                <td style={{ color: 'var(--ink-soft)' }}>
                  {e.maxEntries - e.entriesLeft} of {e.maxEntries} taken
                </td>
                <td className="num">
                  <Link to={`/organizer/events/${e.id}`} className="btn btn-outline btn-small" aria-label={`Manage ${e.title}`}>
                    Manage
                  </Link>
                </td>
              </tr>
            ))}
            {!loading && events.length === 0 && !error && (
              <tr>
                <td colSpan={5} className="empty">
                  {tab ? 'No events with this status.' : 'No events yet. Create your first one.'}
                </td>
              </tr>
            )}
            {loading && (
              <tr>
                <td colSpan={5} className="empty">
                  Loading…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
