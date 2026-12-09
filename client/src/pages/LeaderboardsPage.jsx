// Leaderboards (UC-09, FR-JDG-04): published rounds for everyone; unpublished
// ones too for the organizer, the round's judges and admins. Refreshes every
// 15 seconds (Module 7 replaces this with live updates).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { judgingApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { LiveBadge } from '../components/LiveBadge';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert } from '../components/ui';
import { PLACE_LABEL, score } from '../lib/judgingFormat';


function Board({ roundId, final }) {
  const board = useApi(() => judgingApi.leaderboard(roundId), roundId);
  const { reload } = board;
  const { user } = useAuth();
  const liveStatus = useLiveRefresh(user ? [`leaderboard:${roundId}`] : [], reload);
  const data = board.data;
  const rows = data?.leaderboard ?? [];
  const published = data?.round.resultsPublished;
  const podium = published && final ? rows.filter((r) => r.rank !== null && r.rank <= 3) : [];

  return (
    <>
      <ErrorAlert error={board.error} />
      {liveStatus === 'live' && (
        <p className="cell-sub">
          <LiveBadge status={liveStatus} /> Scores appear here as judges save them.
        </p>
      )}
      {data && !published && (
        <div className="alert alert-warn">
          <strong>Not published yet.</strong> Only the organizer, the judges of this round and admins see this. It updates as judges save marks.
        </div>
      )}
      {podium.length > 0 && (
        <section aria-label="Winners" className="podium">
          {podium.map((r) => (
            <div key={r.registrationId} className={`podium-card${r.rank === 1 ? ' podium-first' : ''}`}>
              <span className="podium-place">{PLACE_LABEL[r.rank]}</span>
              <span className="podium-name">{r.name}</span>
              <span className="cell-sub">{score(r.score)} / 10</span>
            </div>
          ))}
        </section>
      )}
      <div className="table-box">
        <table className="table" aria-busy={board.loading}>
          <caption className="visually-hidden">{data ? `${data.event.title}, ${data.round.name}` : 'Leaderboard'}</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Entry</th>
              <th scope="col">Score</th>
              <th scope="col">Judges scored</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.registrationId}>
                <td className="rank-cell">{r.rank ?? '—'}</td>
                <td>
                  <div className="cell-name">{r.name}</div>
                  <div className="cell-sub">{r.kind === 'team' ? 'Team' : 'Individual'}</div>
                </td>
                <td style={{ fontWeight: 600 }}>{score(r.score)}</td>
                <td>{r.judgesScored}</td>
              </tr>
            ))}
            {data && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="empty">
                  No confirmed entries in this event.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function LeaderboardsPage() {
  const [params, setParams] = useSearchParams();
  const list = useApi(() => judgingApi.leaderboards());
  const events = list.data?.events ?? [];
  const wantedRound = Number(params.get('round')) || null;
  const [eventId, setEventId] = useState(null);
  const event = events.find((e) => e.id === eventId) ?? events.find((e) => e.rounds.some((r) => r.id === wantedRound)) ?? events[0] ?? null;
  const round = event?.rounds.find((r) => r.id === wantedRound) ?? event?.rounds[event.rounds.length - 1] ?? null;
  const lastOrder = event ? Math.max(...event.rounds.map((r) => r.order)) : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Leaderboards</h1>
          <p className="page-sub">Average of the judges&apos; weighted totals, out of 10. Equal scores share a rank.</p>
        </div>
      </div>
      <ErrorAlert error={list.error} />
      {list.data && events.length === 0 && <p>No results have been published yet.</p>}
      {event && (
        <div className="filters">
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label htmlFor="lb-event" className="field-label">
              Event
            </label>
            <select
              id="lb-event"
              className="select"
              value={event.id}
              onChange={(e) => {
                setEventId(Number(e.target.value));
                setParams({});
              }}
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
          </div>
          <div role="group" aria-label="Round" className="chips">
            {event.rounds.map((r) => (
              <button key={r.id} type="button" className="chip" aria-pressed={round?.id === r.id} onClick={() => setParams({ round: String(r.id) })}>
                {r.name}
                {r.resultsPublished ? '' : ' · draft'}
              </button>
            ))}
          </div>
        </div>
      )}
      {round && <Board key={round.id} roundId={round.id} final={round.order === lastOrder} />}
    </>
  );
}
