// Organizer: one event — status steps (FR-EV-10), edit details (FR-EV-06),
// rounds (FR-EV-05) and their scoring criteria (weights total 100).
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { eventsApi, venuesApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { BackLink } from '../components/eventUi';
import { EventForm } from '../components/EventForm';
import { ErrorAlert, SavedNote, SelectField, TextField } from '../components/ui';
import { CATEGORY_LABEL, NEXT_STATUS, entryText, formatRange, formatTime, localDate, money, toIso } from '../lib/eventFormat';

const STEPS = ['draft', 'published', 'ongoing', 'completed'];
const STEP_LABEL = { draft: 'Draft', published: 'Published', ongoing: 'Ongoing', completed: 'Completed' };
const STATUS_NOTE = {
  draft: 'Only you can see this event. Publish it to open registration.',
  published: 'Visible to everyone. Registration is open until the first round starts.',
  ongoing: 'The event is running. Judges can score rounds.',
  completed: 'Finished. The event can no longer be changed.',
  cancelled: 'Cancelled. Its venue times are free for other events again.',
};

function StatusSteps({ status }) {
  const current = STEPS.indexOf(status);
  return (
    <section className="panel" aria-label="Status" style={{ padding: '20px 24px', gap: 12 }}>
      <ol className="status-steps">
        {STEPS.map((step, i) => (
          <li key={step} className={i < current ? 'done' : undefined} aria-current={i === current ? 'step' : undefined}>
            <span className="n">{i + 1}</span>
            {STEP_LABEL[step]}
          </li>
        ))}
      </ol>
      <p style={{ fontSize: 14, color: status === 'cancelled' ? 'var(--danger)' : 'var(--ink-soft)' }}>{STATUS_NOTE[status]}</p>
    </section>
  );
}

// Add a round, or change one (name, venue, day and times).
function RoundForm({ event, round = null, venues, onSaved, onCancel }) {
  const [form, setForm] = useState(() => ({
    name: round?.name ?? '',
    venueId: String(round?.venue.id ?? ''),
    date: localDate(round?.startsAt ?? event.startsAt),
    start: round ? formatTime(round.startsAt) : '',
    end: round ? formatTime(round.endsAt) : '',
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const prefix = round ? `round-${round.id}` : 'new-round';

  async function handleSubmit(e) {
    e.preventDefault();
    const startsAt = toIso(form.date, form.start);
    const endsAt = toIso(form.date, form.end);
    if (!form.name.trim() || !form.venueId || !startsAt || !endsAt) {
      setError({ message: 'Give a name, a venue, a day and both times.', fieldErrors: {} });
      return;
    }
    const body = { name: form.name.trim(), venueId: Number(form.venueId), startsAt, endsAt };
    setBusy(true);
    setError(null);
    try {
      const { event: updated } = round ? await eventsApi.updateRound(event.id, round.id, body) : await eventsApi.addRound(event.id, body);
      onSaved(updated, round ? `Round "${body.name}" updated.` : `Round "${body.name}" added.`);
      if (!round) setForm((f) => ({ ...f, name: '', start: '', end: '' }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`subpanel${round ? '' : ' subpanel-dashed'}`} onSubmit={handleSubmit} noValidate aria-label={round ? `Change round ${round.name}` : 'Add a round'}>
      <h3>{round ? `Change "${round.name}"` : 'Add a round'}</h3>
      {Object.keys(fieldErrors).length === 0 ? <ErrorAlert error={error} /> : <ErrorAlert error={error.message} />}
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <TextField id={`${prefix}-name`} label="Name" value={form.name} onChange={set('name')} placeholder="Semi-final" error={fieldErrors.name} />
        <SelectField id={`${prefix}-venue`} label="Venue" value={form.venueId} onChange={set('venueId')}>
          <option value="">Choose a venue</option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.capacity})
            </option>
          ))}
        </SelectField>
        <TextField id={`${prefix}-date`} label="Day" type="date" value={form.date} onChange={set('date')} />
        <TextField id={`${prefix}-start`} label="Starts" type="time" value={form.start} onChange={set('start')} />
        <TextField id={`${prefix}-end`} label="Ends" type="time" value={form.end} onChange={set('end')} />
      </div>
      <p className="field-hint">
        Must fit inside the event&apos;s time, {formatRange(event.startsAt, event.endsAt)}. Clashes and seats are checked when you save.
      </p>
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          {busy ? 'Saving…' : round ? 'Save round' : 'Add round'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-plain btn-small" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// FR-EV-05: criteria of one round; their weights must add up to 100.
function CriteriaEditor({ event, round, readOnly, onSaved }) {
  const [rows, setRows] = useState(() =>
    round.criteria.length
      ? round.criteria.map((c) => ({ name: c.name, maxMarks: String(c.maxMarks), weight: String(c.weight) }))
      : [{ name: '', maxMarks: '10', weight: '100' }]
  );
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const total = Math.round(rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0) * 100) / 100;
  const ok = total === 100;
  const fieldErrors = error?.fieldErrors ?? {};
  const setRow = (i, field) => (e) => setRows((list) => list.map((r, j) => (j === i ? { ...r, [field]: e.target.value } : r)));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const criteria = rows.map((r) => ({ name: r.name.trim(), maxMarks: Number(r.maxMarks), weight: Number(r.weight) }));
      const { event: updated } = await eventsApi.setCriteria(event.id, round.id, criteria);
      onSaved(updated, `Criteria for "${round.name}" saved.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="subpanel" aria-labelledby="crit-h">
      <h3 id="crit-h">Criteria for &ldquo;{round.name}&rdquo;</h3>
      <ErrorAlert error={error} />
      {rows.map((row, i) => (
        <div key={i} className="criteria-row">
          <TextField
            id={`crit-${i}-name`}
            label={`Criterion ${i + 1}`}
            value={row.name}
            onChange={setRow(i, 'name')}
            disabled={readOnly}
            error={fieldErrors[`criteria.${i}.name`]}
          />
          <TextField id={`crit-${i}-max`} label="Max marks" type="number" min="1" value={row.maxMarks} onChange={setRow(i, 'maxMarks')} disabled={readOnly} />
          <TextField id={`crit-${i}-weight`} label="Weight %" type="number" min="1" max="100" value={row.weight} onChange={setRow(i, 'weight')} disabled={readOnly} />
          {!readOnly && (
            <button
              type="button"
              className="btn btn-plain btn-small"
              aria-label={`Remove criterion ${i + 1}`}
              disabled={rows.length === 1}
              onClick={() => setRows((list) => list.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <div className={`weights ${ok ? 'weights-ok' : 'weights-bad'}`} aria-live="polite">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Weights total {total} of 100</span>
          <span>{ok ? 'Ready to save' : total < 100 ? `${Math.round((100 - total) * 100) / 100} to go` : `${Math.round((total - 100) * 100) / 100} too many`}</span>
        </div>
        <div className="meter-bar">
          <span style={{ width: `${Math.min(100, total)}%` }} />
        </div>
      </div>
      {!readOnly && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-plain btn-small"
            disabled={rows.length >= 10}
            onClick={() => setRows((list) => [...list, { name: '', maxMarks: '10', weight: '' }])}
          >
            Add criterion
          </button>
          <button type="button" className="btn btn-primary btn-small" disabled={!ok || busy} onClick={save}>
            {busy ? 'Saving…' : 'Save criteria'}
          </button>
        </div>
      )}
    </section>
  );
}

export function ManageEventPage() {
  const { id } = useParams();
  const location = useLocation();
  const { data, error, loading, setData } = useApi(() => eventsApi.get(id), id);
  const venuesState = useApi(() => venuesApi.list());
  const venues = venuesState.data?.venues ?? [];

  const [notice, setNotice] = useState(location.state?.notice ?? null);
  const [actionError, setActionError] = useState(null);
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editingRoundId, setEditingRoundId] = useState(null);

  const event = data?.event;
  if (loading && !event) return <p role="status">Loading event…</p>;
  if (error) {
    return (
      <>
        <BackLink to="/organizer/events">My events</BackLink>
        <h1>{error.status === 404 ? 'Event not found' : 'Could not load this event'}</h1>
        <ErrorAlert error={error} />
      </>
    );
  }

  const editable = ['draft', 'published', 'ongoing'].includes(event.status);
  const next = NEXT_STATUS[event.status];
  const selected = event.rounds.find((r) => r.id === selectedId) ?? event.rounds[0];

  function applied(updated, message) {
    setData({ event: updated });
    setNotice(message);
    setActionError(null);
  }

  async function changeStatus(status, message) {
    setActionError(null);
    setNotice(null);
    try {
      const { event: updated } = await eventsApi.setStatus(event.id, status);
      applied(updated, message);
    } catch (err) {
      setActionError(err);
    }
    setConfirmCancel(false);
  }

  async function removeRound(round) {
    setActionError(null);
    try {
      const { event: updated } = await eventsApi.deleteRound(event.id, round.id);
      applied(updated, `Round "${round.name}" removed.`);
    } catch (err) {
      setActionError(err);
    }
  }

  return (
    <>
      <BackLink to="/organizer/events">My events</BackLink>
      <div className="page-head">
        <div>
          <h1>{event.title}</h1>
          <p className="page-sub" style={{ fontSize: 15 }}>
            {CATEGORY_LABEL[event.category]} · {entryText(event)} · {formatRange(event.startsAt, event.endsAt)} · {money(event.fee)}
          </p>
        </div>
        <div className="chips">
          {event.status !== 'draft' && (
            <>
              <Link to={`/events/${event.id}`} className="btn btn-plain">
                Public page
              </Link>
              <Link to={`/organizer/registrations?event=${event.id}`} className="btn btn-plain">
                Registrations
              </Link>
            </>
          )}
          {editable && !editing && (
            <button type="button" className="btn btn-plain" onClick={() => setEditing(true)}>
              Edit details
            </button>
          )}
          {editable && (
            <button type="button" className="btn btn-danger-outline" onClick={() => setConfirmCancel(true)}>
              Cancel event
            </button>
          )}
          {next && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={editing}
              aria-describedby={editing ? 'unsaved-note' : undefined}
              onClick={() => changeStatus(next.status, `Event is now ${next.status}.`)}
            >
              {next.label}
            </button>
          )}
        </div>
      </div>

      {/* The status change uses the saved event, so open edits would be ignored. */}
      {editing && next && (
        <p id="unsaved-note" className="alert alert-warn" role="note">
          Save or cancel your edits below before you {next.label.toLowerCase()} this event: it uses the saved details, not what is in the form.
        </p>
      )}

      {confirmCancel && (
        <div className="confirm" role="alertdialog" aria-labelledby="cancel-q">
          <span id="cancel-q" style={{ flex: '1 1 260px' }}>
            Cancel this event? It cannot be undone, and its venue times are given back.
          </span>
          <button type="button" className="btn btn-danger btn-small" onClick={() => changeStatus('cancelled', 'Event cancelled.')}>
            Yes, cancel it
          </button>
          <button type="button" className="btn btn-plain btn-small" onClick={() => setConfirmCancel(false)}>
            Keep it
          </button>
        </div>
      )}

      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={actionError} />

      <StatusSteps status={event.status} />

      {editing && (
        <EventForm
          event={event}
          save={(body) => eventsApi.update(event.id, body)}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            applied(updated, 'Event details saved.');
          }}
        />
      )}

      <section className="panel" aria-labelledby="rounds-h">
        <h2 id="rounds-h" style={{ fontSize: 20 }}>
          Rounds
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {event.rounds.map((round) => (
            <div key={round.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className={`round-row${round.id === selected?.id ? ' selected' : ''}`}>
                <span className="round-num">{round.order}</span>
                <span className="round-name">{round.name}</span>
                <span className="round-meta">
                  {formatRange(round.startsAt, round.endsAt)} · {round.venue.name}
                </span>
                <span className={round.criteria.length ? 'open-yes' : 'open-no'}>
                  {round.criteria.length ? `${round.criteria.length} criteria` : 'No criteria yet'}
                </span>
                <div className="actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-small"
                    aria-label={`Scoring criteria for ${round.name}`}
                    onClick={() => setSelectedId(round.id)}
                  >
                    Scoring criteria
                  </button>
                  {editable && (
                    <button
                      type="button"
                      className="btn btn-plain btn-small"
                      aria-label={`Change round ${round.name}`}
                      onClick={() => setEditingRoundId(round.id)}
                    >
                      Change
                    </button>
                  )}
                  {event.status === 'draft' && event.rounds.length > 1 && (
                    <button type="button" className="btn btn-danger-outline btn-small" aria-label={`Remove round ${round.name}`} onClick={() => removeRound(round)}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {editingRoundId === round.id && (
                <RoundForm
                  event={event}
                  round={round}
                  venues={venues}
                  onCancel={() => setEditingRoundId(null)}
                  onSaved={(updated, message) => {
                    setEditingRoundId(null);
                    applied(updated, message);
                  }}
                />
              )}
            </div>
          ))}
        </div>

        {selected && (
          <CriteriaEditor
            key={`${selected.id}-${selected.criteria.map((c) => c.id).join('.')}`}
            event={event}
            round={selected}
            readOnly={!editable || selected.resultsPublished}
            onSaved={applied}
          />
        )}

        {editable && <RoundForm event={event} venues={venues} onSaved={applied} />}
      </section>

      {!editable && (
        <p className="field-hint">
          This event is {event.status}, so its rounds can no longer change.
        </p>
      )}
    </>
  );
}
