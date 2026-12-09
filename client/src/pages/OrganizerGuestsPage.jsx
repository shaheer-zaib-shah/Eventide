// Organizer: hostel guests confirmed in their own events, with check-in and
// check-out (FR-ACC-05). The Admin runs the hostel itself on the Hostel page.
import { useState } from 'react';
import { accommodationApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { ErrorAlert, SavedNote } from '../components/ui';
import { StayActions } from '../components/StayActions';
import { ROOM_TYPE_LABEL, stayDay, STAY_STATUS } from '../lib/stayFormat';

const SHOWN = new Set(['waitlisted', 'allocated', 'checked_in', 'checked_out']);

export function OrganizerGuestsPage() {
  const { data, error, loading, reload, setData } = useApi(() => accommodationApi.list());
  useLiveRefresh(['hostel:1'], reload, { types: ['rooms'] });
  const [notice, setNotice] = useState(null);
  const [rowError, setRowError] = useState(null);
  const guests = (data?.requests ?? []).filter((r) => SHOWN.has(r.status));

  function done(updated, message) {
    setRowError(null);
    setNotice(message);
    setData((d) => ({ ...d, requests: d.requests.map((r) => (r.id === updated.id ? { ...updated, events: r.events } : r)) }));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Guests</h1>
          <p className="page-sub">Participants of your events who stay in the hostel. Record when they arrive and leave; leaving frees their place.</p>
        </div>
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={rowError} />
      <ErrorAlert error={error} />
      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Guest</th>
              <th scope="col">Your events</th>
              <th scope="col">Room</th>
              <th scope="col">Stay</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {guests.map((g) => (
              <tr key={g.id}>
                <td>
                  <div className="cell-name">{g.participant.name}</div>
                  <div className="cell-sub">{g.participant.university}</div>
                </td>
                <td>{g.events.join(', ')}</td>
                <td>
                  {g.allocation ? g.allocation.room.name : '—'}
                  <div className="cell-sub">{ROOM_TYPE_LABEL[g.roomType]}</div>
                </td>
                <td>
                  {stayDay(g.checkIn)} to {stayDay(g.checkOut)}
                </td>
                <td>
                  <span className={`badge ${STAY_STATUS[g.status].badge}`}>{STAY_STATUS[g.status].label}</span>
                </td>
                <td>
                  <StayActions stay={g} onDone={done} onError={setRowError} />
                </td>
              </tr>
            ))}
            {!loading && data && guests.length === 0 && (
              <tr>
                <td colSpan={6} className="empty">
                  None of your participants has a paid hostel stay yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
