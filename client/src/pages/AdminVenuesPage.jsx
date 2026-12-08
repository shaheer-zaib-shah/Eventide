// Admin: venues (FR-EV-08) — add, change capacity, delete. A venue with
// upcoming bookings cannot be deleted; one used only in the past is archived.
import { useState } from 'react';
import { venuesApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { PlusIcon } from '../components/eventUi';
import { ErrorAlert, SavedNote, SelectField, TextField } from '../components/ui';
import { VENUE_TYPES, VENUE_TYPE_LABEL } from '../lib/eventFormat';

const EMPTY = { name: '', type: 'hall', capacity: '', location: '', facilities: '' };

function toBody(form) {
  return {
    name: form.name.trim(),
    type: form.type,
    capacity: Number(form.capacity),
    location: form.location.trim(),
    facilities: form.facilities
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean),
  };
}

function VenueForm({ venue = null, onSaved, onCancel }) {
  const [form, setForm] = useState(() =>
    venue
      ? { name: venue.name, type: venue.type, capacity: String(venue.capacity), location: venue.location ?? '', facilities: venue.facilities.join(', ') }
      : EMPTY
  );
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { venue: saved } = venue ? await venuesApi.update(venue.id, toBody(form)) : await venuesApi.create(toBody(form));
      onSaved(saved);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section className="card card-wide" aria-labelledby="venue-form-h">
      <h2 id="venue-form-h">{venue ? `Change ${venue.name}` : 'New venue'}</h2>
      {Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
      <form className="form-grid" onSubmit={handleSubmit} noValidate>
        <TextField label="Name" value={form.name} onChange={set('name')} error={fieldErrors.name} />
        <SelectField label="Type" value={form.type} onChange={set('type')}>
          {VENUE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </SelectField>
        <TextField label="Capacity" type="number" min="1" value={form.capacity} onChange={set('capacity')} error={fieldErrors.capacity} hint="Seats." />
        <TextField label="Location" value={form.location} onChange={set('location')} error={fieldErrors.location} />
        <div className="full">
          <TextField
            label="Facilities"
            optional
            value={form.facilities}
            onChange={set('facilities')}
            error={fieldErrors.facilities}
            hint="Separate with commas, e.g. Projector, Wi-Fi."
          />
        </div>
        <div className="full" style={{ display: 'flex', gap: 12 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : venue ? 'Save venue' : 'Add venue'}
          </button>
          <button type="button" className="btn btn-plain" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

export function AdminVenuesPage() {
  const { data, error, loading, reload } = useApi(() => venuesApi.list());
  const venues = data?.venues ?? [];
  const [mode, setMode] = useState(null); // null | 'new' | venue being changed
  const [notice, setNotice] = useState(null);
  const [rowError, setRowError] = useState(null);

  async function remove(venue) {
    setNotice(null);
    setRowError(null);
    try {
      const result = await venuesApi.remove(venue.id);
      setNotice(result.archived ? `${venue.name} was used by past events, so it was archived instead of deleted.` : `${venue.name} deleted.`);
      reload();
    } catch (err) {
      setRowError(err);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Venues</h1>
          <p className="page-sub">Rooms, halls and labs that events can book, with their seats.</p>
        </div>
        {!mode && (
          <button type="button" className="btn btn-primary" onClick={() => setMode('new')}>
            <PlusIcon />
            Add venue
          </button>
        )}
      </div>

      {mode && (
        <VenueForm
          key={mode === 'new' ? 'new' : mode.id}
          venue={mode === 'new' ? null : mode}
          onCancel={() => setMode(null)}
          onSaved={(saved) => {
            setNotice(`${saved.name} ${mode === 'new' ? 'added' : 'saved'}.`);
            setMode(null);
            reload();
          }}
        />
      )}

      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={rowError} />
      <ErrorAlert error={error} />

      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Venue</th>
              <th scope="col">Type</th>
              <th scope="col" className="num">
                Seats
              </th>
              <th scope="col">Facilities</th>
              <th scope="col" className="num">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {venues.map((v) => (
              <tr key={v.id}>
                <td>
                  <div className="cell-name">{v.name}</div>
                  {v.location && <div className="cell-sub">{v.location}</div>}
                </td>
                <td>{VENUE_TYPE_LABEL[v.type] ?? v.type}</td>
                <td className="num">{v.capacity}</td>
                <td>
                  <div className="chips" style={{ gap: 4 }}>
                    {v.facilities.map((f) => (
                      <span key={f} className="facility">
                        {f}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="num" style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn btn-plain btn-small" aria-label={`Change ${v.name}`} onClick={() => setMode(v)}>
                    Change
                  </button>{' '}
                  <button type="button" className="btn btn-danger-outline btn-small" aria-label={`Delete ${v.name}`} onClick={() => remove(v)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {!loading && venues.length === 0 && !error && (
              <tr>
                <td colSpan={5} className="empty">
                  No venues yet. Add the first one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
