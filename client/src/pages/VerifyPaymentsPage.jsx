// Organizer (own events) and Admin (all): check payments against the bank or
// wallet statement, then verify or reject them (UC-07, FR-PAY-03, FR-PAY-06).
import { useEffect, useState } from 'react';
import { eventsApi, paymentsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, SavedNote } from '../components/ui';
import { PaymentBadge } from '../components/PaymentBadge';
import { formatMoment, money } from '../lib/eventFormat';
import { METHOD_LABEL, PAYMENT_STATUS, paymentItem } from '../lib/paymentFormat';

const FILTERS = ['pending', 'verified', 'rejected', 'refund_pending', ''];
const TYPES = [
  { value: '', label: 'All types' },
  { value: 'registration', label: 'Registration' },
  { value: 'sponsorship', label: 'Sponsorship' },
  { value: 'accommodation', label: 'Accommodation' },
];

// The screenshot, fetched with the token and shown from memory.
function Screenshot({ payment }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let url = null;
    let live = true;
    paymentsApi
      .receipt(payment.id)
      .then(({ blob, fileName }) => {
        url = URL.createObjectURL(blob);
        if (live) setFile({ url, fileName, pdf: blob.type === 'application/pdf' });
      })
      .catch((err) => live && setError(err));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [payment.id]);

  if (error) return <ErrorAlert error={error} />;
  if (!file) return <p role="status">Loading screenshot…</p>;
  return (
    <figure className="shot">
      {file.pdf ? (
        <a href={file.url} target="_blank" rel="noreferrer" className="btn btn-outline">
          Open the PDF receipt
        </a>
      ) : (
        <img src={file.url} alt={`Transaction screenshot uploaded by ${payment.payer.name}`} />
      )}
      <figcaption>
        {file.fileName} ·{' '}
        <a href={file.url} target="_blank" rel="noreferrer">
          Open full size
        </a>
      </figcaption>
    </figure>
  );
}

function Row({ payment: p, onDone }) {
  const [open, setOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const item = paymentItem(p);
  const pending = p.status === 'pending';

  async function act(call, message) {
    setBusy(true);
    setError(null);
    try {
      const { payment } = await call();
      onDone(payment, message(payment));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const verify = () =>
    act(
      () => paymentsApi.verify(p.id),
      (x) =>
        x.status !== 'verified'
          ? `Payment from ${p.payer.name} recorded, but the ${p.type} was cancelled meanwhile: refund it.`
          : p.type === 'accommodation'
            ? x.accommodation?.status === 'allocated'
              ? `Payment from ${p.payer.name} verified. They are placed in room ${x.accommodation.roomName}.`
              : `Payment from ${p.payer.name} verified, but no room fits every night: they are wait-listed. Place them in Hostel.`
            : p.type === 'sponsorship'
            ? `Payment from ${p.payer.name} verified. Their ${item.entry} of ${item.title} is now active.`
            : `Payment from ${p.payer.name} verified. ${item.entry.startsWith('Team') ? 'Their team is' : 'They are'} now confirmed for ${item.title}.`
    );
  const reject = () => {
    if (reason.trim().length < 5) {
      setError({ message: 'Give a reason of at least 5 characters; the payer will see it.' });
      return;
    }
    act(() => paymentsApi.reject(p.id, reason.trim()), () => `Payment from ${p.payer.name} rejected. They can see your reason and pay again${p.type === 'registration' ? ' while their hold lasts' : ''}.`);
  };

  return (
    <>
      <tr>
        <td>
          <div className="cell-name">{p.payer.name}</div>
          <div className="cell-sub">{formatMoment(p.createdAt)}</div>
        </td>
        <td>
          {item.title}
          <div className="cell-sub">{item.entry}</div>
        </td>
        <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{money(p.amount)}</td>
        <td>
          {METHOD_LABEL[p.method]}
          <div className="mono">{p.transactionRef}</div>
        </td>
        <td>
          {p.receipt ? (
            <button type="button" className="btn btn-outline btn-small" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${open ? 'Hide' : 'Show'} screenshot from ${p.payer.name}`}>
              {open ? 'Hide' : 'View'}
            </button>
          ) : (
            <span className="cell-sub">None</span>
          )}
        </td>
        <td>
          <PaymentBadge status={p.status} />
          {p.rejectionReason && <div className="cell-note">&quot;{p.rejectionReason}&quot;</div>}
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          {pending && !rejecting && (
            <div className="chips">
              <button type="button" className="btn btn-success btn-small" disabled={busy} onClick={verify} aria-label={`Verify payment from ${p.payer.name}`}>
                Verify
              </button>
              <button type="button" className="btn btn-danger-outline btn-small" disabled={busy} onClick={() => setRejecting(true)} aria-label={`Reject payment from ${p.payer.name}`}>
                Reject
              </button>
            </div>
          )}
        </td>
      </tr>
      {(open || rejecting || error) && (
        <tr>
          <td colSpan={7} className="row-detail">
            <ErrorAlert error={error} />
            {open && (
              <div className="shot-row">
                <Screenshot payment={p} />
                <div className="shot-help">
                  <strong>Check against your statement</strong>
                  <span>
                    Look for <strong>{money(p.amount)}</strong> with reference <strong className="mono">{p.transactionRef}</strong> from {p.payer.name}. The amount on the
                    screenshot must match; the reference must be on your statement, not just on the picture.
                  </span>
                </div>
              </div>
            )}
            {rejecting && (
              <div className="reject-row">
                <div className="field" style={{ flex: '1 1 360px' }}>
                  <label htmlFor={`why-${p.id}`} className="field-label">
                    Why are you rejecting it? {p.payer.name} will see this.
                  </label>
                  <input id={`why-${p.id}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                </div>
                <button type="button" className="btn btn-danger" disabled={busy} onClick={reject}>
                  Reject payment
                </button>
                <button type="button" className="btn btn-plain" onClick={() => setRejecting(false)}>
                  Back
                </button>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

export function VerifyPaymentsPage() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const [filters, setFilters] = useState({ status: 'pending', eventId: '', type: '', from: '', to: '' });
  const [notice, setNotice] = useState(null);
  const events = useApi(() => eventsApi.mine());
  const key = JSON.stringify(filters);
  const { data, error, loading, setData } = useApi(() => paymentsApi.list(filters), key);
  const payments = data?.payments ?? [];
  const set = (name) => (e) => setFilters((f) => ({ ...f, [name]: e.target.value }));

  function done(payment, message) {
    setData((d) => ({ ...d, payments: d.payments.map((x) => (x.id === payment.id ? payment : x)) }));
    setNotice(message);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{admin ? 'Payments' : 'Verify payments'}</h1>
          <p className="page-sub">Compare each reference and screenshot with your bank or wallet statement, then verify or reject it.</p>
        </div>
      </div>
      <div role="group" aria-label="Filter by status" className="chips">
        {FILTERS.map((s) => (
          <button key={s || 'all'} type="button" className="chip" aria-pressed={filters.status === s} onClick={() => setFilters((f) => ({ ...f, status: s }))}>
            {s ? PAYMENT_STATUS[s] : 'All'}
          </button>
        ))}
      </div>
      <div className="filters" style={{ gap: 16 }}>
        <div className="field" style={{ flex: '1 1 240px' }}>
          <label htmlFor="pay-event" className="field-label">
            Event
          </label>
          <select id="pay-event" className="select" value={filters.eventId} onChange={set('eventId')}>
            <option value="">{admin ? 'All events' : 'All my events'}</option>
            {(events.data?.events ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </div>
        {admin && (
          <div className="field" style={{ flex: '0 1 200px' }}>
            <label htmlFor="pay-type" className="field-label">
              Type
            </label>
            <select id="pay-type" className="select" value={filters.type} onChange={set('type')}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field" style={{ flex: '0 1 170px' }}>
          <label htmlFor="pay-from" className="field-label">
            From
          </label>
          <input id="pay-from" type="date" className="input" value={filters.from} onChange={set('from')} />
        </div>
        <div className="field" style={{ flex: '0 1 170px' }}>
          <label htmlFor="pay-to" className="field-label">
            To
          </label>
          <input id="pay-to" type="date" className="input" value={filters.to} onChange={set('to')} />
        </div>
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={error} />
      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Payer</th>
              <th scope="col">For</th>
              <th scope="col">Amount</th>
              <th scope="col">Method · reference</th>
              <th scope="col">Screenshot</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <Row key={p.id} payment={p} onDone={done} />
            ))}
            {!loading && !error && payments.length === 0 && (
              <tr>
                <td colSpan={7} className="empty">
                  No payments with these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-foot">
        <span>
          Showing {payments.length} of {data?.total ?? 0} payments
        </span>
        <span>Refund due: give the money back outside Eventide; the row stays as a record.</span>
      </div>
    </>
  );
}
