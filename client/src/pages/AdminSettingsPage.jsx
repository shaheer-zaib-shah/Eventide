// Admin: platform settings. Eventide hosts many events, each with its own
// dates, so the only platform-wide rule today is the seat-hold time (FR-REG-01).
import { useState } from 'react';
import { api } from '../api/apiClient';
import { usePlatformSettings } from '../hooks/usePlatformSettings';
import { ErrorAlert, SavedNote, TextField } from '../components/ui';

export function AdminSettingsPage() {
  const { settings, error: loadError, loading, setSettings } = usePlatformSettings();
  const [hours, setHours] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Fill the form once, when the settings first arrive.
  if (settings && hours === null) setHours(String(settings.seatHoldHours));

  const fieldErrors = error?.fieldErrors ?? {};

  async function handleSubmit(e) {
    e.preventDefault();
    setSaved(false);
    setBusy(true);
    setError(null);
    try {
      const { settings: updated } = await api.put('/settings', { seatHoldHours: Number(hours) });
      setSettings(updated);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">Rules that apply to every event on Eventide.</p>
        </div>
      </div>

      <ErrorAlert error={loadError} />
      {loading && <p role="status">Loading settings…</p>}

      {hours !== null && (
        <section className="card" aria-labelledby="hold-h">
          <h2 id="hold-h">Seat hold</h2>
          {Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
          <form className="stack" style={{ gap: 20 }} onSubmit={handleSubmit} noValidate>
            <div style={{ maxWidth: 260 }}>
              <TextField
                label="Hold a seat for (hours)"
                type="number"
                min="1"
                max="168"
                value={hours}
                onChange={(e) => {
                  setSaved(false);
                  setHours(e.target.value);
                }}
                error={fieldErrors.seatHoldHours}
              />
            </div>
            <p className="field-hint" style={{ marginTop: -12 }}>
              When a participant registers for an event, their seat is kept this long while they pay. Unpaid seats are
              then released. Between 1 and 168 hours (one week).
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, paddingTop: 4 }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save settings'}
              </button>
              {saved && <SavedNote>Settings saved</SavedNote>}
            </div>
          </form>
        </section>
      )}
    </>
  );
}
