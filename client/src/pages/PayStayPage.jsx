// Participant: pay for a hostel stay (FR-ACC-02, UC-06). Same form as any
// payment; the amount is the nightly price × nights, paid to the hostel.
import { Link, useParams } from 'react-router';
import { accommodationApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { BackLink } from '../components/eventUi';
import { PayForm, PaymentSent } from './PayPage';
import { money } from '../lib/eventFormat';
import { nightsText, ROOM_TYPE_LABEL, stayDay, STAY_STATUS } from '../lib/stayFormat';

function Summary({ stay, amount, payTo }) {
  return (
    <section className="card pay-summary" aria-labelledby="sum-h">
      <h2 id="sum-h">What you are paying for</h2>
      <dl className="facts">
        <div>
          <dt>Room type</dt>
          <dd>{ROOM_TYPE_LABEL[stay.roomType]}</dd>
        </div>
        <div>
          <dt>Stay</dt>
          <dd>
            {stayDay(stay.checkIn)} to {stayDay(stay.checkOut)}
          </dd>
        </div>
      </dl>
      <div className="fee-row">
        <span>Amount to pay</span>
        <strong>{money(amount)}</strong>
      </div>
      <p className="field-hint">
        {nightsText(stay.nights)} × {money(stay.pricePerNight)}, the nightly price when you asked. You cannot change it.
      </p>
      <div className="pay-to">
        <strong>Where to send it</strong>
        <span className="field-hint">{payTo.organizerName}</span>
        <span className="pre">{payTo.paymentDetails || 'The Admin has not added the hostel payment details yet. Contact them before paying.'}</span>
      </div>
    </section>
  );
}

export function PayStayPage() {
  const { id } = useParams();
  const { data, error, loading, setData } = useApi(() => accommodationApi.quote(id), id);
  const latest = data?.payments?.[0] ?? null;
  const stay = data?.request;

  let box = null;
  if (stay) {
    if (latest && (latest.status === 'pending' || latest.status === 'verified')) box = <PaymentSent payment={latest} item="accommodation" />;
    else if (stay.status !== 'pending_payment') {
      box = (
        <p role="status">
          This stay is {STAY_STATUS[stay.status].label.toLowerCase()}, so there is nothing to pay. <Link to="/participant/accommodation">Accommodation</Link>
        </p>
      );
    } else {
      box = (
        <PayForm
          itemField="accommodationRequestId"
          itemId={stay.id}
          amount={data.amount}
          rejected={latest?.status === 'rejected' ? latest : null}
          onSent={(payment) => setData((d) => ({ ...d, payments: [payment, ...d.payments] }))}
        />
      );
    }
  }

  return (
    <>
      <BackLink to="/participant/accommodation">Accommodation</BackLink>
      <div className="page-head">
        <div>
          <h1>Pay for your stay</h1>
          <p className="page-sub">Pay the hostel outside Eventide, then tell us the transaction reference. The Admin checks it against the hostel's statement.</p>
        </div>
      </div>
      <ErrorAlert error={error} />
      {loading && <p role="status">Loading…</p>}
      {stay && (
        <div className="pay-layout">
          <Summary stay={stay} amount={data.amount} payTo={data.payTo} />
          <section className="card pay-box" aria-labelledby="pay-h">
            {box}
          </section>
        </div>
      )}
    </>
  );
}
