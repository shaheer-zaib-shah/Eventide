// Sponsor: pay for a sponsorship (UC-15 step 4, UC-06). Same form as a
// registration payment; the amount is the price accepted in the contract.
import { Link, useParams } from 'react-router';
import { sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { BackLink } from '../components/eventUi';
import { PayForm, PaymentSent } from './PayPage';
import { formatDay, formatMoment, money } from '../lib/eventFormat';

function Summary({ sponsorship: s, amount, payTo }) {
  return (
    <section className="card pay-summary" aria-labelledby="sum-h">
      <h2 id="sum-h">What you are paying for</h2>
      <dl className="facts">
        <div>
          <dt>Package</dt>
          <dd>{s.package.name}</dd>
        </div>
        <div>
          <dt>Event</dt>
          <dd>
            {s.event.title} · {formatDay(s.event.startsAt)}
          </dd>
        </div>
        <div>
          <dt>Contract accepted</dt>
          <dd>{formatMoment(s.termsAcceptedAt)}</dd>
        </div>
      </dl>
      <div className="fee-row">
        <span>Amount to pay</span>
        <strong>{money(amount)}</strong>
      </div>
      <p className="field-hint">The package price when you accepted the contract. You cannot change it.</p>
      <div className="pay-to">
        <strong>Where to send it</strong>
        {payTo.organizerName && <span className="field-hint">From {payTo.organizerName}, organizer of this event</span>}
        <span className="pre">{payTo.paymentDetails || 'The organizer has not added payment details yet. Contact them before paying.'}</span>
      </div>
    </section>
  );
}

export function PaySponsorshipPage() {
  const { id } = useParams();
  const { data, error, loading, setData } = useApi(() => sponsorshipsApi.quote(id), id);
  const latest = data?.payments?.[0] ?? null;
  const sponsorship = data?.sponsorship;

  let box = null;
  if (sponsorship) {
    if (latest && (latest.status === 'pending' || latest.status === 'verified')) box = <PaymentSent payment={latest} item="sponsorship" />;
    else if (sponsorship.status !== 'pending_payment') {
      box = (
        <p role="status">
          This sponsorship is {sponsorship.status.replace('_', ' ')}, so there is nothing to pay. <Link to="/sponsor/deliverables">My sponsorships</Link>
        </p>
      );
    } else {
      box = (
        <PayForm
          itemField="sponsorshipId"
          itemId={sponsorship.id}
          amount={data.amount}
          rejected={latest?.status === 'rejected' ? latest : null}
          onSent={(payment) => setData((d) => ({ ...d, payments: [payment, ...d.payments] }))}
        />
      );
    }
  }

  return (
    <>
      <BackLink to="/sponsor/deliverables">My sponsorships</BackLink>
      <div className="page-head">
        <div>
          <h1>{sponsorship ? `Pay for the ${sponsorship.package.name} sponsorship` : 'Pay for a sponsorship'}</h1>
          <p className="page-sub">Pay outside Eventide, then tell us the transaction reference. The organizer checks it against their statement.</p>
        </div>
      </div>
      <ErrorAlert error={error} />
      {loading && <p role="status">Loading…</p>}
      {sponsorship && (
        <div className="pay-layout">
          <Summary sponsorship={sponsorship} amount={data.amount} payTo={data.payTo} />
          <section className="card pay-box" aria-labelledby="pay-h">
            {box}
          </section>
        </div>
      )}
    </>
  );
}
