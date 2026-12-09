// Participant: pay for a registration (UC-06, FR-PAY-01, FR-PAY-02).
// The amount comes from the server; the payer pays outside Eventide and sends
// the method, the transaction reference and a screenshot of the transaction.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { paymentsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { BackLink } from '../components/eventUi';
import { PaymentBadge } from '../components/PaymentBadge';
import { formatDay, formatMoment, formatTime, money, plainMessage, timeLeft } from '../lib/eventFormat';
import { MAX_RECEIPT_BYTES, METHOD_LABEL, PAYMENT_METHODS, RECEIPT_TYPES, fileSize } from '../lib/paymentFormat';

function Summary({ registration: r, amount, payTo }) {
  const team = r.kind === 'team';
  const pending = r.status === 'pending_payment';
  return (
    <section className="card pay-summary" aria-labelledby="sum-h">
      <h2 id="sum-h">What you are paying for</h2>
      <dl className="facts">
        <div>
          <dt>Event</dt>
          <dd>{r.event.title}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>
            {formatDay(r.event.startsAt)} · {formatTime(r.event.startsAt)}
          </dd>
        </div>
        <div>
          <dt>Entry</dt>
          <dd>{team ? `Team "${r.team.name}" · ${r.seatCount} people` : 'Individual'}</dd>
        </div>
        <div>
          <dt>Fee</dt>
          <dd>{team ? 'Per team' : 'Per participant'}</dd>
        </div>
      </dl>
      <div className="fee-row">
        <span>Amount to pay</span>
        <strong>{money(amount)}</strong>
      </div>
      <p className="field-hint">Worked out by Eventide from the event fee. You cannot change it.</p>
      {pending && r.holdExpiresAt && (
        <div className="check check-warn">
          <span>
            Place held until <strong>{formatMoment(r.holdExpiresAt)}</strong> · {timeLeft(r.holdExpiresAt)} left. While the organizer checks your payment, the
            place stays yours even if the hold runs out.
          </span>
        </div>
      )}
      <div className="pay-to">
        <strong>Where to send it</strong>
        {payTo.organizerName && <span className="field-hint">From {payTo.organizerName}, organizer of this event</span>}
        <span className="pre">{payTo.paymentDetails || 'The organizer has not added payment details yet. Contact them before paying.'}</span>
      </div>
    </section>
  );
}

// What verifying switches on, in the words of each kind of item.
const DONE_TEXT = {
  registration: {
    verified: (
      <>
        The organizer found your payment. Your registration is <strong>confirmed</strong>.
      </>
    ),
    pending: (
      <>
        The organizer compares your reference and screenshot with their statement. Once they verify it you are <strong>confirmed</strong>; if they reject it you
        will see why and can pay again.
      </>
    ),
  },
  sponsorship: {
    verified: (
      <>
        The organizer found your payment. Your sponsorship is <strong>active</strong>.
      </>
    ),
    pending: (
      <>
        The organizer compares your reference and screenshot with their statement. Once they verify it your sponsorship is <strong>active</strong>; if they reject
        it you will see why and can pay again.
      </>
    ),
  },
  accommodation: {
    verified: (
      <>
        The Admin found your payment. See <strong>Accommodation</strong> for your room.
      </>
    ),
    pending: (
      <>
        The Admin compares your reference and screenshot with the hostel's statement. Once they verify it you get a <strong>room</strong> (or a place on the
        waiting list if none is free); if they reject it you will see why and can pay again.
      </>
    ),
  },
};

export function PaymentSent({ payment, item = 'registration' }) {
  return (
    <>
      <div className="done-head">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M7.5 12.5l3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2>{payment.status === 'verified' ? 'Payment verified' : 'Payment sent for checking'}</h2>
      </div>
      <dl className="facts">
        <div>
          <dt>Amount</dt>
          <dd>{money(payment.amount)}</dd>
        </div>
        <div>
          <dt>Method</dt>
          <dd>{METHOD_LABEL[payment.method]}</dd>
        </div>
        <div>
          <dt>Reference</dt>
          <dd className="mono">{payment.transactionRef}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <PaymentBadge status={payment.status} />
          </dd>
        </div>
      </dl>
      <p>{payment.status === 'verified' ? DONE_TEXT[item].verified : DONE_TEXT[item].pending}</p>
      <Link to="/payments" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
        Payment history
      </Link>
    </>
  );
}

export function PayForm({ itemField = 'registrationId', itemId, amount, rejected, onSent }) {
  const [method, setMethod] = useState('jazzcash');
  const [ref, setRef] = useState('');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function pickFile(e) {
    const chosen = e.target.files?.[0] ?? null;
    let problem = null;
    if (chosen && !RECEIPT_TYPES.includes(chosen.type)) problem = 'Choose a JPG, PNG or PDF file.';
    else if (chosen && chosen.size > MAX_RECEIPT_BYTES) problem = 'The file must be at most 2 MB.';
    setErrors((x) => ({ ...x, receipt: problem }));
    setFile(problem ? null : chosen);
  }

  async function submit(e) {
    e.preventDefault();
    const local = {};
    if (ref.trim().length < 4) local.transactionRef = 'Enter the transaction reference (at least 4 characters).';
    if (!file) local.receipt = errors.receipt || 'Attach a screenshot of the transaction.';
    setErrors(local);
    if (Object.keys(local).length) return;
    const form = new FormData();
    form.append(itemField, String(itemId));
    form.append('method', method);
    form.append('transactionRef', ref.trim());
    form.append('receipt', file);
    setBusy(true);
    setError(null);
    try {
      const { payment } = await paymentsApi.submit(form);
      onSent(payment);
    } catch (err) {
      const fields = err.fieldErrors ?? {};
      const mapped = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, plainMessage(v)]));
      setErrors(mapped);
      if (!Object.keys(mapped).length) setError(err);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <h2 id="pay-h">Tell us about your payment</h2>
      {rejected && (
        <div role="alert" className="alert alert-error">
          <strong>Your last payment was rejected.</strong> Organizer&apos;s reason: &quot;{rejected.rejectionReason}&quot; Check the details and send it again.
        </div>
      )}
      <ErrorAlert error={error} />
      <fieldset className="method-set">
        <legend className="field-label">How did you pay?</legend>
        <div className="method-grid">
          {PAYMENT_METHODS.map((m) => (
            <button key={m.value} type="button" className="method" aria-pressed={method === m.value} onClick={() => setMethod(m.value)}>
              {m.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="pay-ref" className="field-label">
          Transaction reference
        </label>
        <input
          id="pay-ref"
          className="input"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          aria-invalid={errors.transactionRef ? 'true' : undefined}
          aria-describedby="pay-ref-hint pay-ref-err"
        />
        {errors.transactionRef && (
          <span id="pay-ref-err" className="field-error">
            {errors.transactionRef}
          </span>
        )}
        <span id="pay-ref-hint" className="field-hint">
          The ID on your bank slip or wallet SMS, e.g. TID 0123456789.
        </span>
      </div>
      <div className="field">
        <span className="field-label">
          Screenshot of the transaction <span className="optional">(required)</span>
        </span>
        <label htmlFor="pay-file" className={`drop${errors.receipt ? ' drop-error' : ''}`}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 16V4M7 9l5-5 5 5M4 20h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>
            <strong>{file ? `${file.name} · ${fileSize(file.size)}` : 'Choose a screenshot'}</strong>
            <span className="field-hint">The bank or wallet confirmation screen. JPG, PNG or PDF, up to 2 MB</span>
          </span>
        </label>
        <input
          id="pay-file"
          className="visually-hidden"
          type="file"
          accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
          onChange={pickFile}
          aria-invalid={errors.receipt ? 'true' : undefined}
          aria-describedby="pay-file-err"
        />
        {errors.receipt && (
          <span id="pay-file-err" className="field-error">
            {errors.receipt}
          </span>
        )}
      </div>
      <button type="submit" className="btn btn-amber" disabled={busy} style={{ alignSelf: 'flex-start' }}>
        {busy ? 'Sending…' : `Submit payment of ${money(amount)}`}
      </button>
    </form>
  );
}

export function PayPage() {
  const { id } = useParams();
  const { data, error, loading, setData } = useApi(() => paymentsApi.quote(id), id);
  const latest = data?.payments?.[0] ?? null;
  const registration = data?.registration;

  function sent(payment) {
    setData((d) => ({ ...d, payments: [payment, ...d.payments] }));
  }

  let box = null;
  if (registration) {
    if (latest && (latest.status === 'pending' || latest.status === 'verified')) box = <PaymentSent payment={latest} />;
    else if (registration.status !== 'pending_payment') {
      box = (
        <p role="status">
          This registration is {registration.status.replace('_', ' ')}, so there is nothing to pay. <Link to="/participant/registrations">My registrations</Link>
        </p>
      );
    } else box = <PayForm itemId={registration.id} amount={data.amount} rejected={latest?.status === 'rejected' ? latest : null} onSent={sent} />;
  }

  return (
    <>
      <BackLink to="/participant/registrations">My registrations</BackLink>
      <div className="page-head">
        <div>
          <h1>{registration ? `Pay for ${registration.event.title}` : 'Pay for a registration'}</h1>
          <p className="page-sub">Pay outside Eventide, then tell us the transaction reference. The organizer checks it against their statement.</p>
        </div>
      </div>
      <ErrorAlert error={error} />
      {loading && <p role="status">Loading…</p>}
      {registration && (
        <div className="pay-layout">
          <Summary registration={registration} amount={data.amount} payTo={data.payTo} />
          <section className="card pay-box" aria-labelledby="pay-h">
            {box}
          </section>
        </div>
      )}
    </>
  );
}
