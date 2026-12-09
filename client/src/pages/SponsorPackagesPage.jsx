// Sponsor: choose an event and a package, accept the contract (UC-15,
// FR-SPN-01, FR-SPN-02). Slots left update live as other sponsors buy.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { eventsApi, sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../live/useLive';
import { ErrorAlert, SelectField } from '../components/ui';
import { formatDay, money } from '../lib/eventFormat';
import { priceText, slotsText, takesSponsors } from '../lib/sponsorFormat';

function PackageCard({ pkg, picked, onPick }) {
  return (
    <article className={`card package-card${picked ? ' package-picked' : ''}`} aria-labelledby={`pkg-${pkg.id}`}>
      <div className="package-head">
        <h2 id={`pkg-${pkg.id}`}>{pkg.name}</h2>
        <span className={pkg.soldOut ? 'package-slots package-sold' : 'package-slots'}>{slotsText(pkg)}</span>
      </div>
      <strong className="package-price">{priceText(pkg.price, money)}</strong>
      <ul className="package-benefits">
        {pkg.benefits.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      <button type="button" className="btn btn-primary" disabled={pkg.soldOut} onClick={() => onPick(pkg)} aria-label={pkg.soldOut ? `${pkg.name} is sold out` : `Choose ${pkg.name}`}>
        {pkg.soldOut ? 'Sold out' : 'Choose'}
      </button>
    </article>
  );
}

function Contract({ pkg, event, onDone, onCancel, onConflict }) {
  const [agreed, setAgreed] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!agreed) {
      setTermsError(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { sponsorship } = await sponsorshipsApi.choose({ eventId: event.id, packageId: pkg.id, acceptTerms: true });
      onDone(sponsorship);
    } catch (err) {
      setError(err);
      setBusy(false);
      if (err.status === 409) onConflict(); // sold out meanwhile: show the real slots
    }
  }

  return (
    <section className="card contract" aria-labelledby="contract-h">
      <h2 id="contract-h">
        {pkg.name} sponsorship · {event.title}
      </h2>
      <div className="contract-terms" tabIndex={0} aria-label="Contract terms">
        The sponsor pays {priceText(pkg.price, money)} to the organizer of {event.title} within 7 days, to the account shown on the payment page. The organizer
        delivers the benefits listed above during the event and records each one in Eventide. The sponsor supplies its logo and stall material at least 3 days
        before the event. If the event is cancelled, the payment is refunded in full.
      </div>
      <label className="radio" htmlFor="accept-terms">
        <input
          id="accept-terms"
          type="checkbox"
          checked={agreed}
          onChange={(e) => {
            setAgreed(e.target.checked);
            setTermsError(false);
          }}
          aria-describedby={termsError ? 'terms-err' : undefined}
        />
        <span>I accept the contract terms on behalf of my company.</span>
      </label>
      {termsError && (
        <p id="terms-err" role="alert" className="field-error">
          Accept the contract terms to continue.
        </p>
      )}
      <ErrorAlert error={error} />
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={confirm} disabled={busy}>
          {busy ? 'Saving…' : pkg.price === 0 ? 'Confirm sponsorship' : 'Confirm and go to payment'}
        </button>
        <button type="button" className="btn btn-plain" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

export function SponsorPackagesPage() {
  const navigate = useNavigate();
  const eventsQ = useApi(() => eventsApi.browse({ pageSize: 50 }));
  const events = (eventsQ.data?.events ?? []).filter(takesSponsors);
  const [chosenId, setChosenId] = useState('');
  const eventId = chosenId || (events[0] ? String(events[0].id) : '');
  const event = events.find((e) => String(e.id) === eventId) ?? null;
  const pkgsQ = useApi(() => (eventId ? sponsorshipsApi.packages(eventId) : Promise.resolve({ packages: [] })), eventId);
  const [picked, setPicked] = useState(null);
  useLiveRefresh(eventId ? [`event:${eventId}`] : [], pkgsQ.reload, { types: ['sponsors'] });

  function done(sponsorship) {
    navigate(sponsorship.status === 'active' ? '/sponsor/deliverables' : `/payments/sponsorships/${sponsorship.id}`);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sponsor an event</h1>
          <p className="page-sub">Pick an event, then a package. Slots count per event.</p>
        </div>
      </div>
      <ErrorAlert error={eventsQ.error} />
      {eventsQ.data && events.length === 0 && <p className="empty">No events are open for sponsors right now.</p>}
      {events.length > 0 && (
        <div style={{ maxWidth: 420 }}>
          <SelectField
            label="Event"
            value={eventId}
            onChange={(e) => {
              setChosenId(e.target.value);
              setPicked(null);
            }}
          >
            {events.map((e) => (
              <option key={e.id} value={String(e.id)}>
                {e.title} · {formatDay(e.startsAt)}
              </option>
            ))}
          </SelectField>
        </div>
      )}
      <ErrorAlert error={pkgsQ.error} />
      <div className="package-grid">
        {(pkgsQ.data?.packages ?? []).map((p) => (
          <PackageCard key={p.id} pkg={p} picked={picked?.id === p.id} onPick={setPicked} />
        ))}
      </div>
      {picked && event && <Contract key={`${event.id}-${picked.id}`} pkg={picked} event={event} onDone={done} onCancel={() => setPicked(null)} onConflict={pkgsQ.reload} />}
    </>
  );
}
