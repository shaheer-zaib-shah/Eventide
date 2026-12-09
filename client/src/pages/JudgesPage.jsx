// Organizer (own events) and Admin: assign judges to rounds, follow scoring,
// publish results (FR-JDG-01, FR-JDG-05, UC-10).
import { useState } from 'react';
import { Link } from 'react-router';
import { eventsApi, judgingApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert, SavedNote } from '../components/ui';
import { formatDay, formatTime } from '../lib/eventFormat';

function RoundCard({ round, judges, final, onChanged, onNotice }) {
  const [pick, setPick] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const assigned = new Set(round.judges.map((j) => j.judgeId));
  const free = judges.filter((j) => !assigned.has(j.id));
  const published = round.resultsPublished;

  async function run(call, done) {
    setBusy(true);
    setError(null);
    try {
      const result = await call();
      onChanged(result);
      if (done) onNotice(done);
      setPick('');
      setConfirming(false);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  const progress =
    round.entries === 0
      ? 'No confirmed entries yet'
      : round.scoredEntries === round.entries
        ? `All ${round.entries} entries scored`
        : `${round.scoredEntries} of ${round.entries} entries scored so far`;

  return (
    <section className="card round-card" aria-labelledby={`round-${round.id}`}>
      <div className="round-head">
        <div>
          <h2 id={`round-${round.id}`}>{round.name}</h2>
          <span className="cell-sub">
            {formatDay(round.startsAt)}, {formatTime(round.startsAt)}–{formatTime(round.endsAt)} · {round.criteria.length} criteria
          </span>
        </div>
        <span className={`badge ${published ? 'badge-pay-pending' : 'badge-pay-verified'}`}>{published ? 'Results published' : 'Scoring open'}</span>
      </div>
      <ErrorAlert error={error} />
      <div className="stack-8">
        <span className="field-label">Judges</span>
        {round.judges.length === 0 && <span className="cell-sub">No judges yet.</span>}
        <ul className="judge-chips">
          {round.judges.map((j) => (
            <li key={j.judgeId}>
              <span>
                <strong>{j.name}</strong> · scored {j.sheetsDone} of {round.entries}
              </span>
              {!published && j.sheetsDone === 0 && (
                <button type="button" className="chip-remove" aria-label={`Remove ${j.name}`} disabled={busy} onClick={() => run(() => judgingApi.unassign(round.id, j.judgeId))}>
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
        {!published && (
          <div className="filters">
            <div className="field" style={{ flex: '0 1 300px' }}>
              <label htmlFor={`add-${round.id}`} className="field-label">
                Add a judge
              </label>
              <select id={`add-${round.id}`} className="select" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a judge…</option>
                {free.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.fullName}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn btn-outline" disabled={!pick || busy} onClick={() => run(() => judgingApi.assign(round.id, Number(pick)))}>
              Assign
            </button>
          </div>
        )}
        {!published && round.criteria.length === 0 && (
          <span className="field-error">
            This round has no scoring criteria yet. Add them on the <Link to={`/organizer/events/${round.eventId}`}>event page</Link>.
          </span>
        )}
      </div>
      <div className="round-foot">
        <span>{progress}</span>
        <div className="chips">
          <Link to={`/leaderboards?round=${round.id}`} className="btn btn-outline">
            Leaderboard
          </Link>
          {!published && !confirming && (
            <button type="button" className="btn btn-amber" onClick={() => setConfirming(true)}>
              Publish results
            </button>
          )}
        </div>
      </div>
      {confirming && (
        <div role="alertdialog" aria-labelledby={`pub-${round.id}`} className="confirm-box">
          <strong id={`pub-${round.id}`}>Publish the results of {round.name}?</strong>
          <span>
            {round.scoredEntries < round.entries ? `${round.entries - round.scoredEntries} entries have no score yet and will be listed as not ranked. ` : ''}
            Scores are then locked, every participant sees their own score, rank and feedback, and the leaderboard becomes public.
            {final ? ' This is the final round: the top three ranks are recorded as the winners and shown on the event page.' : ''}
          </span>
          <div className="chips">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run(async () => (await judgingApi.publish(round.id), judgingApi.forEvent(round.eventId)), `Results of ${round.name} published.`)}
            >
              Publish and lock
            </button>
            <button type="button" className="btn btn-plain" onClick={() => setConfirming(false)}>
              Not yet
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function JudgesPage() {
  const events = useApi(() => eventsApi.mine());
  const [eventId, setEventId] = useState('');
  const [notice, setNotice] = useState(null);
  const list = (events.data?.events ?? []).filter((e) => e.status !== 'cancelled');
  const chosen = eventId || (list[0] ? String(list[0].id) : '');
  const judging = useApi(() => (chosen ? judgingApi.forEvent(chosen) : Promise.resolve(null)), chosen);
  const judges = useApi(() => judgingApi.judges());
  const rounds = judging.data?.rounds ?? [];
  const lastOrder = Math.max(0, ...rounds.map((r) => r.order));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Judges and results</h1>
          <p className="page-sub">Assign judges to each round, follow their scoring, then publish the results. Publishing locks the scores.</p>
        </div>
      </div>
      <ErrorAlert error={events.error || judges.error} />
      {events.data && list.length === 0 && <p>You have no events yet.</p>}
      {list.length > 0 && (
        <div className="field" style={{ maxWidth: 420 }}>
          <label htmlFor="judging-event" className="field-label">
            Event
          </label>
          <select
            id="judging-event"
            className="select"
            value={chosen}
            onChange={(e) => {
              setEventId(e.target.value);
              setNotice(null);
            }}
          >
            {list.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} · {formatDay(e.startsAt)}
              </option>
            ))}
          </select>
        </div>
      )}
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={judging.error} />
      {judging.loading && !judging.data && <p role="status">Loading…</p>}
      {rounds.map((round) => (
        <RoundCard
          key={round.id}
          round={{ ...round, eventId: judging.data.event.id }}
          judges={judges.data?.judges ?? []}
          final={round.order === lastOrder}
          onChanged={(data) => judging.setData(data)}
          onNotice={setNotice}
        />
      ))}
    </>
  );
}
