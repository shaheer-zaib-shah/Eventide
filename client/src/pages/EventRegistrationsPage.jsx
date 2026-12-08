// Organizer (and Admin): who entered an event, by status, with a CSV export (FR-REG-08).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { eventsApi, registrationsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert } from '../components/ui';
import { REGISTRATION_STATUS, formatDay, formatMoment, memberNames } from '../lib/eventFormat';

const FILTERS = ['', 'pending_payment', 'confirmed', 'cancelled', 'expired'];

function Stat({ label, value, tone }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd style={tone ? { color: tone } : undefined}>{value}</dd>
    </div>
  );
}

function saveFile({ blob, fileName }) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function EventRegistrationsPage() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState('');
  const [exportError, setExportError] = useState(null);
  const [exporting, setExporting] = useState(false);

  const events = useApi(() => eventsApi.mine());
  const list = (events.data?.events ?? []).filter((e) => e.status !== 'draft');
  const eventId = Number(params.get('event')) || list[0]?.id || null;
  const regs = useApi(() => (eventId ? registrationsApi.forEvent(eventId) : Promise.resolve(null)), eventId);
  const event = regs.data?.event;
  const all = regs.data?.registrations ?? [];
  const shown = all.filter((r) => !status || r.status === status);
  const active = all.filter((r) => r.status === 'pending_payment' || r.status === 'confirmed');
  const team = event?.type === 'team';

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      saveFile(await registrationsApi.exportCsv(eventId));
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Registrations</h1>
          <p className="page-sub">Who entered your events, and who still has to pay.</p>
        </div>
        {eventId && (
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={exporting}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {exporting ? 'Preparing…' : 'Export CSV'}
          </button>
        )}
      </div>
      <ErrorAlert error={events.error ?? exportError} />

      {!events.loading && list.length === 0 && !events.error && (
        <p className="empty" style={{ border: '1px dashed var(--field-border)', borderRadius: 12 }}>
          Publish an event to start taking registrations.
        </p>
      )}

      {list.length > 0 && (
        <div className="filters" style={{ gap: 16 }}>
          <div className="field" style={{ flex: '1 1 280px' }}>
            <label htmlFor="reg-event" className="field-label">
              Event
            </label>
            <select
              id="reg-event"
              className="select"
              value={eventId ?? ''}
              onChange={(e) => {
                setParams({ event: e.target.value });
                setStatus('');
              }}
            >
              {list.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} · {formatDay(e.startsAt)}
                </option>
              ))}
            </select>
          </div>
          <div role="group" aria-label="Filter by status" className="chips">
            {FILTERS.map((s) => (
              <button key={s || 'all'} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
                {s ? REGISTRATION_STATUS[s] : 'All'}
              </button>
            ))}
          </div>
        </div>
      )}

      {event && (
        <dl className="stats">
          <Stat label={team ? 'Teams in' : 'Participants in'} value={`${active.length} of ${event.maxEntries}`} />
          <Stat label="Confirmed" value={all.filter((r) => r.status === 'confirmed').length} tone="var(--success)" />
          <Stat label="Pending payment" value={all.filter((r) => r.status === 'pending_payment').length} tone="#6a3e10" />
          <Stat label="People" value={active.reduce((n, r) => n + r.seatCount, 0)} />
        </dl>
      )}
      <ErrorAlert error={regs.error} />

      {eventId && (
        <div className="table-box">
          <table className="table" aria-busy={regs.loading}>
            <thead>
              <tr>
                <th scope="col">{team ? 'Team' : 'Participant'}</th>
                <th scope="col">{team ? 'Members' : 'E-mail'}</th>
                <th scope="col">Status</th>
                <th scope="col">Registered</th>
                <th scope="col">Hold ends</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const leader = r.members.find((m) => m.isLeader) ?? r.members[0];
                const universities = [...new Set(r.members.map((m) => m.university).filter(Boolean))].join(', ');
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="cell-name">{r.kind === 'team' ? r.team.name : leader.fullName}</div>
                      <div className="cell-sub">{r.kind === 'team' ? `${r.seatCount} people` : universities}</div>
                    </td>
                    <td>
                      {r.kind === 'team' ? memberNames(r) : leader.email}
                      {r.kind === 'team' && universities && <div className="cell-sub">{universities}</div>}
                    </td>
                    <td>
                      <span className={`badge badge-reg-${r.status}`}>{REGISTRATION_STATUS[r.status]}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-soft)' }}>{formatMoment(r.createdAt)}</td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-soft)' }}>{r.holdExpiresAt ? formatMoment(r.holdExpiresAt) : '—'}</td>
                  </tr>
                );
              })}
              {!regs.loading && shown.length === 0 && !regs.error && (
                <tr>
                  <td colSpan={5} className="empty">
                    {status ? 'No registrations with this status.' : 'No registrations yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {eventId && <p className="field-hint">The CSV has one row per registration: team, leader, every member with e-mail, universities, status and times.</p>}
    </>
  );
}
