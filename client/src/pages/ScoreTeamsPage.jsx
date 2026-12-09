// Judge: score the confirmed entries of assigned rounds (UC-08, FR-JDG-02,
// FR-JDG-03). Marks can change until the organizer publishes the results.
import { useState } from 'react';
import { judgingApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { formatDay, formatTime, plainMessage } from '../lib/eventFormat';
import { liveTotal, markProblem } from '../lib/judgingFormat';

function ScoreForm({ roundId, criteria, entry, locked, onSaved }) {
  const start = entry.sheet ? Object.fromEntries(Object.entries(entry.sheet.marks).map(([k, v]) => [k, String(v)])) : {};
  const [marks, setMarks] = useState(start);
  const [feedback, setFeedback] = useState(entry.sheet?.feedback ?? '');
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = liveTotal(criteria, marks);

  async function save(e) {
    e.preventDefault();
    const missing = criteria.find((c) => marks[c.id] === undefined || marks[c.id] === '');
    const bad = criteria.find((c) => markProblem(c, marks[c.id]));
    if (missing || bad) {
      const c = missing ?? bad;
      setError({ message: missing ? `${c.name}: enter a mark` : `${c.name}: marks must be between 0 and ${c.maxMarks}` });
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const numeric = Object.fromEntries(criteria.map((c) => [c.id, Number(marks[c.id])]));
      const result = await judgingApi.saveScores(roundId, entry.registrationId, numeric, feedback.trim());
      setSaved(true);
      onSaved(entry.registrationId, { marks: numeric, feedback: feedback.trim(), total: result.total });
    } catch (err) {
      setError({ ...err, message: plainMessage(err.message) });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save} noValidate className="card sheet" aria-labelledby="sheet-h">
      <div className="round-head">
        <div>
          <h2 id="sheet-h">{entry.name}</h2>
          <span className="cell-sub">
            {entry.kind === 'team' ? `Team · ${entry.members} members` : 'Individual'}
          </span>
        </div>
        <div className="total-box" aria-live="polite">
          <span className="cell-sub">Your total</span>
          <strong>
            {total === null ? '—' : total.toFixed(2)} <span className="cell-sub">/ 10</span>
          </strong>
        </div>
      </div>
      {error && (
        <div role="alert" className="alert alert-error">
          {error.message}
        </div>
      )}
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Criterion</th>
            <th scope="col">Weight</th>
            <th scope="col">Marks</th>
          </tr>
        </thead>
        <tbody>
          {criteria.map((c) => {
            const problem = markProblem(c, marks[c.id]);
            return (
              <tr key={c.id}>
                <td>
                  <label htmlFor={`mark-${c.id}`} className="cell-name">
                    {c.name}
                  </label>
                  <div className="cell-sub">out of {c.maxMarks}</div>
                </td>
                <td>{c.weight}%</td>
                <td>
                  <input
                    id={`mark-${c.id}`}
                    className="input mark-input"
                    inputMode="decimal"
                    value={marks[c.id] ?? ''}
                    disabled={locked}
                    onChange={(e) => {
                      setMarks((m) => ({ ...m, [c.id]: e.target.value }));
                      setSaved(false);
                    }}
                    aria-invalid={problem ? 'true' : undefined}
                    aria-describedby={problem ? `mark-err-${c.id}` : undefined}
                  />
                  {problem && (
                    <div id={`mark-err-${c.id}`} className="field-error">
                      {problem}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="field">
        <label htmlFor="feedback" className="field-label">
          Feedback for the {entry.kind === 'team' ? 'team' : 'participant'} <span className="optional">(optional; shown after results are published)</span>
        </label>
        <textarea id="feedback" className="textarea" rows={3} maxLength={1000} value={feedback} disabled={locked} onChange={(e) => setFeedback(e.target.value)} />
      </div>
      <div className="chips" style={{ alignItems: 'center' }}>
        <button type="submit" className="btn btn-primary" disabled={locked || busy}>
          {busy ? 'Saving…' : 'Save marks'}
        </button>
        {saved && (
          <span role="status" className="status-ok">
            Saved. The leaderboard is updated.
          </span>
        )}
      </div>
      <p className="field-hint">Total = sum of (marks ÷ out of × weight) ÷ 10. Weights add up to 100.</p>
    </form>
  );
}

export function ScoreTeamsPage() {
  const rounds = useApi(() => judgingApi.myRounds());
  const [roundId, setRoundId] = useState('');
  const list = rounds.data?.rounds ?? [];
  const chosen = roundId || (list[0] ? String(list[0].id) : '');
  const sheet = useApi(() => (chosen ? judgingApi.sheet(chosen) : Promise.resolve(null)), chosen);
  const [pick, setPick] = useState(null);
  const entries = sheet.data?.entries ?? [];
  const current = entries.find((e) => e.registrationId === pick) ?? entries[0] ?? null;
  const locked = !sheet.data?.canScore;
  const scored = entries.filter((e) => e.sheet?.total !== null && e.sheet?.total !== undefined).length;

  function saved(registrationId, data) {
    sheet.setData((d) => ({ ...d, entries: d.entries.map((e) => (e.registrationId === registrationId ? { ...e, sheet: data } : e)) }));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Score teams</h1>
          <p className="page-sub">Rounds you are assigned to. Only confirmed entries are listed. You can change marks until the organizer publishes results.</p>
        </div>
      </div>
      <ErrorAlert error={rounds.error} />
      {rounds.data && list.length === 0 && <p>You are not assigned to any round yet. The organizer of an event assigns judges.</p>}
      {list.length > 0 && (
        <div className="filters">
          <div className="field" style={{ flex: '1 1 320px' }}>
            <label htmlFor="judge-round" className="field-label">
              Round
            </label>
            <select
              id="judge-round"
              className="select"
              value={chosen}
              onChange={(e) => {
                setRoundId(e.target.value);
                setPick(null);
              }}
            >
              {list.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.event.title} · {r.name} ({formatDay(r.startsAt)}, {formatTime(r.startsAt)})
                </option>
              ))}
            </select>
          </div>
          {sheet.data && (
            <span className="cell-sub" style={{ paddingBottom: 12 }}>
              You have scored <strong>{scored} of {entries.length}</strong> entries
            </span>
          )}
        </div>
      )}
      <ErrorAlert error={sheet.error} />
      {sheet.data?.notice && (
        <div role="status" className="alert alert-info">
          {sheet.data.notice}
        </div>
      )}
      {sheet.data && entries.length === 0 && <p>No confirmed entries in this event yet.</p>}
      {current && (
        <div className="score-layout">
          <nav aria-label="Entries" className="entry-list">
            <ul>
              {entries.map((e) => {
                const done = e.sheet?.total !== null && e.sheet?.total !== undefined;
                return (
                  <li key={e.registrationId}>
                    <button type="button" aria-current={e.registrationId === current.registrationId ? 'true' : undefined} onClick={() => setPick(e.registrationId)}>
                      <span>
                        <span className="cell-name">{e.name}</span>
                        <span className="cell-sub">{e.kind === 'team' ? `Team · ${e.members}` : 'Individual'}</span>
                      </span>
                      <span className={`badge ${done ? 'badge-pay-verified' : 'badge-muted'}`}>{done ? 'Scored' : 'Not scored'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <ScoreForm key={`${chosen}-${current.registrationId}`} roundId={chosen} criteria={sheet.data.round.criteria} entry={current} locked={locked} onSaved={saved} />
        </div>
      )}
    </>
  );
}
