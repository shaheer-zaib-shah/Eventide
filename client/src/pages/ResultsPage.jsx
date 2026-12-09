// Participant: own results per round once published (FR-JDG-06): rank, average
// score, average marks per criterion and the judges' feedback.
import { useParams } from 'react-router';
import { judgingApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { BackLink } from '../components/eventUi';
import { PLACE_LABEL, score } from '../lib/judgingFormat';

function RoundResult({ round }) {
  return (
    <section className="card result-card" aria-labelledby={`res-${round.id}`}>
      <div className="round-head">
        <h2 id={`res-${round.id}`}>{round.name}</h2>
        {round.resultsPublished && (
          <div className="chips" style={{ gap: 24 }}>
            <div>
              <div className="cell-sub">Rank</div>
              <strong className="big-number">
                {round.rank ?? '—'} <span className="cell-sub">of {round.of}</span>
              </strong>
            </div>
            <div>
              <div className="cell-sub">Average score</div>
              <strong className="big-number">
                {score(round.score)} <span className="cell-sub">/ 10</span>
              </strong>
            </div>
          </div>
        )}
      </div>
      {!round.resultsPublished && <p className="page-sub">Results not published yet.</p>}
      {round.resultsPublished && round.rank === null && <p className="page-sub">Your entry was not scored in this round.</p>}
      {round.resultsPublished && round.criteria.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Criterion</th>
              <th scope="col">Weight</th>
              <th scope="col">Average marks</th>
            </tr>
          </thead>
          <tbody>
            {round.criteria.map((c) => (
              <tr key={c.id}>
                <td className="cell-name">{c.name}</td>
                <td>{c.weight}%</td>
                <td>
                  {c.averageMarks} / {c.maxMarks}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {round.resultsPublished && round.feedback.length > 0 && (
        <div className="stack-8">
          <span className="field-label">Judges&apos; feedback</span>
          {round.feedback.map((text, i) => (
            <blockquote key={i} className="feedback">
              <strong>Judge {i + 1}:</strong> {text}
            </blockquote>
          ))}
        </div>
      )}
    </section>
  );
}

export function ResultsPage() {
  const { id } = useParams();
  const { data, error, loading } = useApi(() => judgingApi.results(id), id);
  const team = data?.registration.kind === 'team';
  return (
    <>
      <BackLink to="/participant/registrations">My registrations</BackLink>
      <div className="page-head">
        <div>
          <h1>{data ? `Your results · ${data.event.title}` : 'Your results'}</h1>
          {data && <p className="page-sub">{team ? `Team "${data.registration.team.name}". ` : ''}Shown once the organizer publishes each round.</p>}
        </div>
      </div>
      <ErrorAlert error={error} />
      {loading && <p role="status">Loading…</p>}
      {data?.place && (
        <div className="alert alert-winner">
          <strong>{PLACE_LABEL[data.place]}!</strong> {team ? 'Your team is' : 'You are'} one of the winners of {data.event.title}.
        </div>
      )}
      {data && [...data.rounds].reverse().map((r) => <RoundResult key={r.id} round={r} />)}
    </>
  );
}
