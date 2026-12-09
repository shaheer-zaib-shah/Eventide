// Sponsor: my sponsorships, what is left to pay, and each deliverable's
// progress as the organizer updates it (UC-16, FR-SPN-04). Updates arrive live.
import { useState } from 'react';
import { Link } from 'react-router';
import { sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useLiveRefresh } from '../live/useLive';
import { ErrorAlert } from '../components/ui';
import { formatDay, formatMoment, money } from '../lib/eventFormat';
import { DELIVERABLE_LABEL, SPONSORSHIP_STATUS } from '../lib/sponsorFormat';

function Deliverables({ sponsorship: s }) {
  const { delivered, total } = s.progress;
  return (
    <div className="stack-8">
      <div className="meter">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <strong>Deliverables</strong>
          <span>
            {delivered} of {total} delivered
          </span>
        </div>
        <div className="meter-bar" role="progressbar" aria-label={`Deliverables of ${s.event.title} delivered`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={delivered}>
          <span style={{ width: `${total ? (delivered / total) * 100 : 0}%` }} />
        </div>
      </div>
      <ul className="deliverable-list">
        {s.deliverables.map((d) => (
          <li key={d.id}>
            <span>{d.description}</span>
            <span className={`deliverable-status deliverable-${d.status}`}>{DELIVERABLE_LABEL[d.status]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SponsorshipCard({ sponsorship: s, onCancelled }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const status = SPONSORSHIP_STATUS[s.status];

  async function cancel() {
    setError(null);
    try {
      const { sponsorship } = await sponsorshipsApi.cancel(s.id);
      onCancelled(sponsorship);
    } catch (err) {
      setError(err);
    }
  }

  return (
    <article className="card stack" aria-labelledby={`sp-${s.id}`}>
      <div className="package-head">
        <h2 id={`sp-${s.id}`}>
          {s.package.name} · {s.event.title}
        </h2>
        <span className={`badge ${status.badge}`}>{status.label}</span>
      </div>
      <p className="cell-sub">
        {formatDay(s.event.startsAt)} · organizer {s.event.organizerName} · contract accepted {formatMoment(s.termsAcceptedAt)} · {s.price === 0 ? 'free (in kind)' : money(s.price)}
      </p>
      <ErrorAlert error={error} />
      {s.status === 'pending_payment' && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to={`/payments/sponsorships/${s.id}`} className="btn btn-amber" aria-label={`Pay for the ${s.package.name} sponsorship of ${s.event.title}`}>
            Pay {money(s.price)}
          </Link>
          {confirming ? (
            <span className="confirm">
              Withdraw this sponsorship?{' '}
              <button type="button" className="btn btn-danger btn-small" onClick={cancel}>
                Withdraw
              </button>{' '}
              <button type="button" className="btn btn-plain btn-small" onClick={() => setConfirming(false)}>
                Keep it
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn-plain btn-small" onClick={() => setConfirming(true)}>
              Withdraw
            </button>
          )}
        </div>
      )}
      {s.status === 'active' && <Deliverables sponsorship={s} />}
    </article>
  );
}

export function MySponsorshipsPage() {
  const { user } = useAuth();
  const { data, error, loading, reload, setData } = useApi(() => sponsorshipsApi.mine());
  useLiveRefresh([`user:${user.id}`], reload, { types: ['sponsorship', 'notification'] });
  const list = data?.sponsorships ?? [];

  const replace = (updated) => setData((d) => ({ ...d, sponsorships: d.sponsorships.map((x) => (x.id === updated.id ? updated : x)) }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My sponsorships</h1>
          <p className="page-sub">Each sponsorship becomes active once the organizer verifies your payment. Then you can follow its deliverables here.</p>
        </div>
        <Link to="/sponsor/packages" className="btn btn-primary">
          Sponsor an event
        </Link>
      </div>
      <ErrorAlert error={error} />
      {loading && !data && <p role="status">Loading…</p>}
      {data && list.length === 0 && (
        <p className="empty">
          No sponsorships yet. <Link to="/sponsor/packages">Choose a package</Link> to sponsor an event.
        </p>
      )}
      <div className="stack">
        {list.map((s) => (
          <SponsorshipCard key={s.id} sponsorship={s} onCancelled={replace} />
        ))}
      </div>
    </>
  );
}
