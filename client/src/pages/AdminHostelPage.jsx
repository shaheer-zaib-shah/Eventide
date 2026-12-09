// Admin: runs the hostel (decision 2026-12-10). Nightly prices and payment
// details, rooms with their guests tonight (live), and every stay request:
// place wait-listed guests by hand, check guests in and out (FR-ACC-02..05).
import { useState } from 'react';
import { accommodationApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { ErrorAlert, SavedNote, SelectField, TextField } from '../components/ui';
import { StayActions } from '../components/StayActions';
import { money } from '../lib/eventFormat';
import { ROOM_TYPES, ROOM_TYPE_LABEL, stayDay, STAY_STATUS } from '../lib/stayFormat';

function HostelSettings({ hostel, onSaved }) {
  const [prices, setPrices] = useState(() => Object.fromEntries(ROOM_TYPES.map((t) => [t.value, String(hostel.prices[t.value])])));
  const [details, setDetails] = useState(hostel.paymentDetails);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    const bad = ROOM_TYPES.find((t) => prices[t.value].trim() === '' || !(Number(prices[t.value]) >= 0));
    if (bad) {
      setError({ message: `Give the ${bad.label} room a price of 0 or more.` });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { hostel: saved } = await accommodationApi.updateHostel({
        prices: Object.fromEntries(ROOM_TYPES.map((t) => [t.value, Number(prices[t.value])])),
        paymentDetails: details,
      });
      onSaved(saved, 'Prices and payment details saved. New prices apply to new requests only.');
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <form className="card card-wide hostel-settings" onSubmit={save} noValidate aria-labelledby="prices-h">
      <h2 id="prices-h">Prices and payment details</h2>
      <div className="form-grid-3">
        {ROOM_TYPES.map((t) => (
          <TextField key={t.value} label={`${t.label}: price a night (PKR)`} inputMode="numeric" value={prices[t.value]} onChange={(e) => setPrices((p) => ({ ...p, [t.value]: e.target.value }))} />
        ))}
      </div>
      <div className="field">
        <label htmlFor="hostel-pay" className="field-label">
          Where guests send the money
        </label>
        <textarea id="hostel-pay" className="textarea" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      </div>
      <ErrorAlert error={error} />
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ alignSelf: 'flex-start' }}>
        Save
      </button>
    </form>
  );
}

function AddRoom({ onAdded }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('double');
  const [gender, setGender] = useState('female');
  const [capacity, setCapacity] = useState('8');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const fields = error?.fieldErrors ?? {};

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { room } = await accommodationApi.addRoom({ name: name.trim(), type, gender, ...(type === 'dormitory' ? { capacity: Number(capacity) } : {}) });
      setName('');
      onAdded(room);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <form className="add-room" onSubmit={add} noValidate aria-label="Add a room">
      <TextField label="Room name" value={name} onChange={(e) => setName(e.target.value)} error={fields.name} maxLength={20} />
      <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value)}>
        {ROOM_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </SelectField>
      <SelectField label="For" value={gender} onChange={(e) => setGender(e.target.value)}>
        <option value="female">Female guests</option>
        <option value="male">Male guests</option>
      </SelectField>
      {type === 'dormitory' && <TextField label="Beds (3 to 12)" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} error={fields.capacity} />}
      <button type="submit" className="btn btn-outline" disabled={busy || !name.trim()}>
        Add room
      </button>
      {Object.keys(fields).length === 0 && <ErrorAlert error={error} />}
    </form>
  );
}

function Rooms({ rooms, onChanged, onError }) {
  async function toggle(room) {
    try {
      const { room: saved } = await accommodationApi.updateRoom(room.id, { isActive: !room.isActive });
      onChanged(saved, `${saved.name} is ${saved.isActive ? 'open' : 'closed'}.`);
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="table-box">
      <table className="table">
        <caption className="visually-hidden">Rooms and guests tonight</caption>
        <thead>
          <tr>
            <th scope="col">Room</th>
            <th scope="col">Type</th>
            <th scope="col">For</th>
            <th scope="col">Tonight</th>
            <th scope="col">
              <span className="visually-hidden">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rooms.map((r) => (
            <tr key={r.id} className={r.isActive ? undefined : 'row-muted'}>
              <td className="cell-name">{r.name}</td>
              <td>{ROOM_TYPE_LABEL[r.type]}</td>
              <td>{r.gender === 'female' ? 'Female' : 'Male'}</td>
              <td>
                {r.isActive ? (
                  <span className="room-meter">
                    <span className="meter" role="meter" aria-valuemin={0} aria-valuemax={r.capacity} aria-valuenow={r.guestsTonight} aria-label={`${r.name} guests tonight`}>
                      <span style={{ width: `${(r.guestsTonight / r.capacity) * 100}%` }} />
                    </span>
                    {r.guestsTonight} of {r.capacity}
                  </span>
                ) : (
                  'Closed'
                )}
              </td>
              <td>
                <button type="button" className="btn btn-plain btn-small" onClick={() => toggle(r)} aria-label={`${r.isActive ? 'Close' : 'Reopen'} ${r.name}`}>
                  {r.isActive ? 'Close' : 'Reopen'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlaceGuest({ stay, rooms, onDone, onError }) {
  const fitting = rooms.filter((r) => r.isActive && r.type === stay.roomType && r.gender === stay.participant.gender);
  const [roomId, setRoomId] = useState('');
  const [busy, setBusy] = useState(false);

  async function place() {
    setBusy(true);
    try {
      const { request } = await accommodationApi.allocate(stay.id, Number(roomId));
      onDone(request, `${stay.participant.name} placed in ${request.allocation.room.name}.`);
      setRoomId('');
    } catch (err) {
      onError(err);
    }
    setBusy(false);
  }

  return (
    <span className="place-guest">
      <select className="select select-small" value={roomId} onChange={(e) => setRoomId(e.target.value)} aria-label={`Room for ${stay.participant.name}`}>
        <option value="">{stay.allocation ? 'Move to…' : 'Choose a room'}</option>
        {fitting.map((r) => (
          <option key={r.id} value={String(r.id)}>
            {r.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-outline btn-small" onClick={place} disabled={busy || !roomId}>
        Place
      </button>
    </span>
  );
}

const FILTERS = ['', 'waitlisted', 'pending_payment', 'allocated', 'checked_in', 'checked_out'];

export function AdminHostelPage() {
  const hostelQ = useApi(() => accommodationApi.hostel());
  const roomsQ = useApi(() => accommodationApi.rooms());
  const [status, setStatus] = useState('');
  const requestsQ = useApi(() => accommodationApi.list({ status: status || undefined }), status);
  useLiveRefresh(['hostel:1'], roomsQ.reload, { types: ['rooms'] });
  useLiveRefresh(['hostel:1'], requestsQ.reload, { types: ['rooms'] });
  const [notice, setNotice] = useState(null);
  const [rowError, setRowError] = useState(null);
  const rooms = roomsQ.data?.rooms ?? [];
  const requests = requestsQ.data?.requests ?? [];

  function said(message) {
    setRowError(null);
    setNotice(message);
  }

  function stayChanged(updated, message) {
    said(message);
    requestsQ.setData((d) => ({ ...d, requests: d.requests.map((r) => (r.id === updated.id ? { ...updated, events: r.events } : r)) }));
    roomsQ.reload();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hostel</h1>
          <p className="page-sub">Rooms, nightly prices and every stay. Paid requests get a room automatically; wait-listed guests are placed here by hand.</p>
        </div>
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={rowError} />
      <ErrorAlert error={hostelQ.error || roomsQ.error || requestsQ.error} />

      {hostelQ.data && <HostelSettings hostel={hostelQ.data.hostel} onSaved={(hostel, message) => (hostelQ.setData({ hostel }), said(message))} />}

      <section className="hostel-section" aria-labelledby="rooms-h">
        <h2 id="rooms-h">Rooms</h2>
        <Rooms rooms={rooms} onChanged={(room, message) => (roomsQ.setData((d) => ({ ...d, rooms: d.rooms.map((r) => (r.id === room.id ? { ...r, ...room } : r)) })), said(message))} onError={setRowError} />
        <AddRoom onAdded={(room) => (roomsQ.reload(), said(`Room ${room.name} added.`))} />
      </section>

      <section className="hostel-section" aria-labelledby="stays-h">
        <h2 id="stays-h">Stays</h2>
        <div role="group" aria-label="Filter stays by status" className="chips">
          {FILTERS.map((s) => (
            <button key={s || 'all'} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s ? STAY_STATUS[s].label : 'All'}
            </button>
          ))}
        </div>
        <div className="table-box">
          <table className="table" aria-busy={requestsQ.loading}>
            <thead>
              <tr>
                <th scope="col">Guest</th>
                <th scope="col">Stay</th>
                <th scope="col">Type and charge</th>
                <th scope="col">Status</th>
                <th scope="col">Room</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((q) => (
                <tr key={q.id}>
                  <td>
                    <div className="cell-name">{q.participant.name}</div>
                    <div className="cell-sub">
                      {q.participant.gender === 'female' ? 'Female' : 'Male'} · {q.events.join(', ') || 'no confirmed event'}
                    </div>
                  </td>
                  <td>
                    {stayDay(q.checkIn)} to {stayDay(q.checkOut)}
                  </td>
                  <td>
                    {ROOM_TYPE_LABEL[q.roomType]}
                    <div className="cell-sub">{money(q.amount)}</div>
                  </td>
                  <td>
                    <span className={`badge ${STAY_STATUS[q.status].badge}`}>{STAY_STATUS[q.status].label}</span>
                  </td>
                  <td>
                    <div className="stay-room">
                      {q.allocation && <span className="cell-name">{q.allocation.room.name}</span>}
                      {(q.status === 'waitlisted' || q.status === 'allocated') && <PlaceGuest stay={q} rooms={rooms} onDone={stayChanged} onError={setRowError} />}
                      <StayActions stay={q} onDone={stayChanged} onError={setRowError} />
                    </div>
                  </td>
                </tr>
              ))}
              {!requestsQ.loading && requestsQ.data && requests.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    No stays{status ? ` that are ${STAY_STATUS[status].label.toLowerCase()}` : ' yet'}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
