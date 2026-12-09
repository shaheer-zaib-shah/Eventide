// Organizer (own events) and Admin: sponsors of each event and their
// deliverables. Changing a status saves at once; the sponsor sees it live (FR-SPN-04).
import { useState } from 'react';
import { eventsApi, sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert, SavedNote, SelectField } from '../components/ui';
import { money } from '../lib/eventFormat';
import { DELIVERABLE_STATUS, SPONSORSHIP_STATUS } from '../lib/sponsorFormat';

function DeliverableSelect({ sponsorship: s, deliverable: d, onSaved, onError }) {
  const [busy, setBusy] = useState(false);

  async function change(e) {
    const status = e.target.value; // read now: the controlled select shows the old value until the list is updated
    setBusy(true);
    try {
      const { sponsorship } = await sponsorshipsApi.setDeliverable(d.id, status);
      onSaved(sponsorship, `${d.description} for ${s.sponsor.companyName}: ${DELIVERABLE_STATUS.find((x) => x.value === status).label}.`);
    } catch (err) {
      onError(err);
    }
    setBusy(false);
  }

  return (
    <select className="select select-small" value={d.status} onChange={change} disabled={busy} aria-label={`Status of ${d.description} for ${s.sponsor.companyName}`}>
      {DELIVERABLE_STATUS.map((x) => (
        <option key={x.value} value={x.value}>
          {x.label}
        </option>
      ))}
    </select>
  );
}

export function OrganizerSponsorsPage() {
  const eventsQ = useApi(() => eventsApi.mine());
  const [eventId, setEventId] = useState('');
  const { data, error, loading, setData } = useApi(() => sponsorshipsApi.list({ eventId: eventId || undefined }), eventId);
  const [notice, setNotice] = useState(null);
  const [rowError, setRowError] = useState(null);
  const list = (data?.sponsorships ?? []).filter((s) => s.status !== 'cancelled');

  function saved(updated, message) {
    setRowError(null);
    setNotice(message);
    setData((d) => ({ ...d, sponsorships: d.sponsorships.map((x) => (x.id === updated.id ? updated : x)) }));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sponsors</h1>
          <p className="page-sub">Sponsorships become active once you verify their payment in Verify payments. Update each deliverable as you complete it; the sponsor sees it at once.</p>
        </div>
      </div>
      <div style={{ maxWidth: 420 }}>
        <SelectField label="Event" value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="">All my events</option>
          {(eventsQ.data?.events ?? []).map((e) => (
            <option key={e.id} value={String(e.id)}>
              {e.title}
            </option>
          ))}
        </SelectField>
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={rowError} />
      <ErrorAlert error={error} />
      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Sponsor</th>
              <th scope="col">Event and package</th>
              <th scope="col">Status</th>
              <th scope="col">Deliverables</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="cell-name">{s.sponsor.companyName}</div>
                  <div className="cell-sub">{s.sponsor.name}</div>
                </td>
                <td>
                  {s.event.title}
                  <div className="cell-sub">
                    {s.package.name} · {s.price === 0 ? 'free (in kind)' : money(s.price)}
                  </div>
                </td>
                <td>
                  <span className={`badge ${SPONSORSHIP_STATUS[s.status].badge}`}>{SPONSORSHIP_STATUS[s.status].label}</span>
                  {s.status === 'active' && (
                    <div className="cell-sub">
                      {s.progress.delivered} of {s.progress.total} delivered
                    </div>
                  )}
                </td>
                <td>
                  {s.status === 'active' ? (
                    <ul className="deliverable-list">
                      {s.deliverables.map((d) => (
                        <li key={d.id}>
                          <span>{d.description}</span>
                          <DeliverableSelect sponsorship={s} deliverable={d} onSaved={saved} onError={setRowError} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="cell-sub">Listed once the payment is verified.</span>
                  )}
                </td>
              </tr>
            ))}
            {!loading && data && list.length === 0 && (
              <tr>
                <td colSpan={4} className="empty">
                  No sponsors yet for {eventId ? 'this event' : 'your events'}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
