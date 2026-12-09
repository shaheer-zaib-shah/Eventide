// Participant (and Sponsor): payment history (FR-PAY-06), with what the
// organizer decided and a "Pay now" for registrations still waiting.
import { useState } from 'react';
import { Link } from 'react-router';
import { accommodationApi, paymentsApi, registrationsApi, sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert } from '../components/ui';
import { PaymentBadge } from '../components/PaymentBadge';
import { formatMoment, money } from '../lib/eventFormat';
import { METHOD_LABEL, PAYMENT_STATUS, paymentItem } from '../lib/paymentFormat';

const FILTERS = ['', 'pending', 'verified', 'rejected', 'refund_pending'];

function note(p) {
  if (p.status === 'pending') return 'Your place is kept while the organizer checks it.';
  if (p.status === 'rejected') return `Organizer: "${p.rejectionReason}"`;
  if (p.status === 'refund_pending') return `The ${p.type} was cancelled; the organizer returns the money outside Eventide.`;
  return '';
}

function ToPay({ payments, userId }) {
  const regs = useApi(() => registrationsApi.mine());
  const waiting = new Set(payments.filter((p) => p.status === 'pending').map((p) => p.registration?.id));
  const due = (regs.data?.registrations ?? []).filter((r) => r.status === 'pending_payment' && !waiting.has(r.id) && r.members.find((m) => m.isLeader)?.id === userId);
  return due.map((r) => (
    <div key={r.id} className="pay-banner">
      <span>
        <strong>{r.event.title}</strong> is waiting for payment · {money(r.event.fee)}
        {r.holdExpiresAt ? ` · hold ends ${formatMoment(r.holdExpiresAt)}` : ''}
      </span>
      <Link to={`/payments/registrations/${r.id}`} className="btn btn-amber" aria-label={`Pay now for ${r.event.title}`}>
        Pay now
      </Link>
    </div>
  ));
}

// Participant: a hostel stay asked for but not paid yet (FR-ACC-02).
function StayToPay({ payments }) {
  const { data } = useApi(() => accommodationApi.overview());
  const stay = data?.request;
  if (!stay || stay.status !== 'pending_payment' || stay.amount <= 0) return null;
  if (payments.some((p) => p.status === 'pending' && p.accommodation?.id === stay.id)) return null;
  return (
    <div className="pay-banner">
      <span>
        <strong>Hostel stay</strong> is waiting for payment · {money(stay.amount)}
      </span>
      <Link to={`/payments/accommodation/${stay.id}`} className="btn btn-amber" aria-label="Pay now for your hostel stay">
        Pay now
      </Link>
    </div>
  );
}

// Sponsor: contracts accepted but not paid yet (UC-15 step 4).
function SponsorshipsToPay({ payments }) {
  const mine = useApi(() => sponsorshipsApi.mine());
  const waiting = new Set(payments.filter((p) => p.status === 'pending').map((p) => p.sponsorship?.id));
  const due = (mine.data?.sponsorships ?? []).filter((s) => s.status === 'pending_payment' && s.price > 0 && !waiting.has(s.id));
  return due.map((s) => (
    <div key={s.id} className="pay-banner">
      <span>
        <strong>
          {s.package.name} sponsorship · {s.event.title}
        </strong>{' '}
        is waiting for payment · {money(s.price)}
      </span>
      <Link to={`/payments/sponsorships/${s.id}`} className="btn btn-amber" aria-label={`Pay now for the ${s.package.name} sponsorship of ${s.event.title}`}>
        Pay now
      </Link>
    </div>
  ));
}

export function MyPaymentsPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const { data, error, loading } = useApi(() => paymentsApi.mine());
  const all = data?.payments ?? [];
  const shown = all.filter((p) => !status || p.status === status);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p className="page-sub">Everything you have paid, and what the organizer decided.</p>
        </div>
      </div>
      {user.role === 'participant' && data && <ToPay payments={all} userId={user.id} />}
      {user.role === 'participant' && data && <StayToPay payments={all} />}
      {user.role === 'sponsor' && data && <SponsorshipsToPay payments={all} />}
      <div role="group" aria-label="Filter by status" className="chips">
        {FILTERS.map((s) => (
          <button key={s || 'all'} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s ? PAYMENT_STATUS[s] : 'All'}
          </button>
        ))}
      </div>
      <ErrorAlert error={error} />
      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Sent</th>
              <th scope="col">For</th>
              <th scope="col">Amount</th>
              <th scope="col">Method · reference</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const item = paymentItem(p);
              return (
                <tr key={p.id}>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-soft)' }}>{formatMoment(p.createdAt)}</td>
                  <td>
                    <div className="cell-name">{item.title}</div>
                    <div className="cell-sub">{item.entry}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{money(p.amount)}</td>
                  <td>
                    {METHOD_LABEL[p.method]}
                    <div className="mono">{p.transactionRef}</div>
                  </td>
                  <td>
                    <PaymentBadge status={p.status} />
                    {note(p) && <div className="cell-note">{note(p)}</div>}
                  </td>
                </tr>
              );
            })}
            {!loading && !error && shown.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  {status ? 'No payments with this status.' : 'No payments yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
