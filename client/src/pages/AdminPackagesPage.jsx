// Admin: sponsorship packages (FR-SPN-01) — price, slots per event and
// benefits. A new price applies to new sponsorships only.
import { useState } from 'react';
import { sponsorshipsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { ErrorAlert, SavedNote } from '../components/ui';
import { benefitsFromText } from '../lib/sponsorFormat';

function PackageRow({ pkg, onSaved }) {
  const [form, setForm] = useState({ price: String(pkg.price), maxSponsors: String(pkg.maxSponsors), benefits: pkg.benefits.join('\n') });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fields = error?.fieldErrors ?? {};
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { package: updated } = await sponsorshipsApi.updatePackage(pkg.id, {
        price: Number(form.price),
        maxSponsors: Number(form.maxSponsors),
        benefits: benefitsFromText(form.benefits),
      });
      onSaved(updated);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  const id = (f) => `pkg-${pkg.id}-${f}`;
  return (
    <tr>
      <td>
        <div className="cell-name">{pkg.name}</div>
      </td>
      <td>
        <label htmlFor={id('price')} className="visually-hidden">
          Price of {pkg.name} in PKR
        </label>
        <input id={id('price')} className="input" type="number" min="0" step="1000" value={form.price} onChange={set('price')} style={{ width: 130 }} aria-invalid={fields.price ? 'true' : undefined} />
      </td>
      <td>
        <label htmlFor={id('slots')} className="visually-hidden">
          Sponsors per event for {pkg.name}
        </label>
        <input id={id('slots')} className="input" type="number" min="1" max="20" value={form.maxSponsors} onChange={set('maxSponsors')} style={{ width: 80 }} aria-invalid={fields.maxSponsors ? 'true' : undefined} />
      </td>
      <td>
        <label htmlFor={id('benefits')} className="visually-hidden">
          Benefits of {pkg.name}, one per line
        </label>
        <textarea id={id('benefits')} className="textarea" rows={4} value={form.benefits} onChange={set('benefits')} style={{ minWidth: 260 }} aria-invalid={fields.benefits ? 'true' : undefined} />
        {error && <span className="field-error">{Object.values(fields)[0] ?? error.message}</span>}
      </td>
      <td className="num">
        <button type="button" className="btn btn-primary btn-small" onClick={save} disabled={busy} aria-label={`Save ${pkg.name}`}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </td>
    </tr>
  );
}

export function AdminPackagesPage() {
  const { data, error, loading, reload } = useApi(() => sponsorshipsApi.packages());
  const [notice, setNotice] = useState(null);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sponsorship packages</h1>
          <p className="page-sub">Offered for every event; slots count per event. A new price applies to new sponsorships only.</p>
        </div>
      </div>
      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={error} />
      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Package</th>
              <th scope="col">Price (PKR)</th>
              <th scope="col">Slots per event</th>
              <th scope="col">Benefits (one per line)</th>
              <th scope="col" className="num">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(data?.packages ?? []).map((p) => (
              <PackageRow
                key={`${p.id}-${p.price}-${p.maxSponsors}-${p.benefits.join('|')}`}
                pkg={p}
                onSaved={(saved) => {
                  setNotice(`${saved.name} saved.`);
                  reload();
                }}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
