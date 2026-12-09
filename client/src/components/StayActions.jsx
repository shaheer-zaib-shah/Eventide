// Check-in / check-out button for one guest (FR-ACC-05), used on the Admin's
// hostel page and the organizer's guests page.
import { useState } from 'react';
import { accommodationApi } from '../api/eventsApi';

export function StayActions({ stay, onDone, onError }) {
  const [busy, setBusy] = useState(false);
  const action =
    stay.status === 'allocated'
      ? { label: 'Check in', run: () => accommodationApi.checkIn(stay.id), note: `${stay.participant.name} checked in to ${stay.allocation?.room.name}.` }
      : stay.status === 'checked_in'
        ? { label: 'Check out', run: () => accommodationApi.checkOut(stay.id), note: `${stay.participant.name} checked out; the place is free again.` }
        : null;
  if (!action) return null;

  async function run() {
    setBusy(true);
    try {
      onDone((await action.run()).request, action.note);
    } catch (err) {
      onError(err);
    }
    setBusy(false);
  }

  return (
    <button type="button" className="btn btn-plain btn-small" onClick={run} disabled={busy} aria-label={`${action.label} ${stay.participant.name}`}>
      {action.label}
    </button>
  );
}
