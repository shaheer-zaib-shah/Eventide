// Admin: convention settings (dates and seat-hold hours, FR-REG-01).
import { useState } from 'react';
import { api } from '../api/apiClient';
import { useConvention } from '../hooks/useConvention';
import { ErrorAlert, SavedNote, TextField } from '../components/ui';

export function AdminSettingsPage() {
  const { convention, error: loadError, loading, setConvention } = useConvention();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Fill the form once, when the settings first arrive.
  if (convention && !form) {
    setForm({ ...convention, seatHoldHours: String(convention.seatHoldHours) });
  }

  const fieldErrors = error?.fieldErrors ?? {};
  const update = (field) => (e) => {
    setSaved(false);
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setSaved(false);
    if (form.startsOn && form.endsOn && form.endsOn < form.startsOn) {
      const message = 'The convention must end on or after its start date.';
      setError({ message, fieldErrors: { endsOn: message } });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { convention: updated } = await api.put('/settings/convention', {
        name: form.name,
        startsOn: form.startsOn,
        endsOn: form.endsOn,
        seatHoldHours: Number(form.seatHoldHours),
      });
      setConvention(updated);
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
          <h1>Convention settings</h1>
          <p className="page-sub">Event dates must fall inside these days. Changes apply to new events and registrations.</p>
        </div>
      </div>

      <ErrorAlert error={loadError} />
      {loading && <p role="status">Loading settings…</p>}

      {form && (
        <section className="card" aria-label="Convention">
          {Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
          <form className="stack" style={{ gap: 20 }} onSubmit={handleSubmit} noValidate>
            <TextField label="Convention name" value={form.name} onChange={update('name')} error={fieldErrors.name} />
            <fieldset className="fieldset">
              <legend>Convention dates</legend>
              <div className="grid-2">
                <TextField label="Starts on" type="date" value={form.startsOn} onChange={update('startsOn')} error={fieldErrors.startsOn} />
                <TextField label="Ends on" type="date" value={form.endsOn} onChange={update('endsOn')} error={fieldErrors.endsOn} />
              </div>
            </fieldset>
            <div style={{ maxWidth: 260 }}>
              <TextField
                label="Seat hold (hours)"
                type="number"
                min="1"
                max="168"
                value={form.seatHoldHours}
                onChange={update('seatHoldHours')}
                error={fieldErrors.seatHoldHours}
              />
            </div>
            <p className="field-hint" style={{ marginTop: -12 }}>
              How long a registration keeps its seat while the participant pays. Between 1 and 168 hours (one week).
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
