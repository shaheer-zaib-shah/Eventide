// Organizer (own events) and Admin (all data): reports with date filters and
// CSV export (FR-RPT-01..05, UC-18). Each table is drawn as a single-series bar
// chart (one hue, value labels on every bar) with the table itself beside it,
// so nothing is told by colour alone.
import { useState } from 'react';
import { reportsApi } from '../api/eventsApi';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, TextField } from '../components/ui';
import { money } from '../lib/eventFormat';

const REPORTS = [
  { type: 'participation', label: 'Participation' },
  { type: 'venues', label: 'Venue use' },
  { type: 'revenue', label: 'Revenue' },
  { type: 'occupancy', label: 'Hostel', adminOnly: true },
  { type: 'results', label: 'Results' },
];

// Which column each chart plots, and the label column beside the bar.
const CHARTS = {
  byEvent: { label: 'title', value: 'registrations' },
  byCategory: { label: 'category', value: 'registrations' },
  byUniversity: { label: 'university', value: 'participants' },
  byGender: { label: 'gender', value: 'participants' },
  byVenueDay: { label: (r) => `${r.venue} · ${r.day}`, value: 'utilisation_pct', max: 100 },
  byType: { label: 'type', value: 'amount' },
  byNight: { label: 'night', value: 'guests', max: (rows) => Math.max(...rows.map((r) => r.places), 1) },
};

const MAX_BARS = 12;

function show(value, unit) {
  if (unit === 'PKR') return money(value);
  if (unit === '%') return `${value}%`;
  return typeof value === 'number' ? value.toLocaleString('en-US') : value;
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

function BarChart({ table }) {
  const spec = CHARTS[table.key];
  if (!spec || table.rows.length === 0) return null;
  const valueCol = table.columns.find((c) => c.key === spec.value);
  const rows = table.rows.slice(0, MAX_BARS);
  const max = typeof spec.max === 'function' ? spec.max(table.rows) : (spec.max ?? Math.max(...rows.map((r) => Number(r[spec.value])), 1));
  const labelOf = (r) => (typeof spec.label === 'function' ? spec.label(r) : String(r[spec.label]));
  return (
    <figure className="bar-chart" aria-label={`${table.title}: ${valueCol.label}`}>
      {rows.map((r, i) => {
        const value = Number(r[spec.value]);
        const text = show(value, valueCol.unit);
        return (
          <div className="bar-row" key={`${labelOf(r)}-${i}`} title={`${labelOf(r)}: ${text}`}>
            <span className="bar-label">{labelOf(r)}</span>
            <span className="bar-track" aria-hidden="true">
              <span className="bar-fill" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
            </span>
            <strong className="bar-value">{text}</strong>
          </div>
        );
      })}
      {table.rows.length > MAX_BARS && <figcaption className="cell-sub">The first {MAX_BARS} of {table.rows.length}; the table lists all.</figcaption>}
    </figure>
  );
}

function ReportTable({ table }) {
  return (
    <section className="card card-wide report-section" aria-labelledby={`t-${table.key}`}>
      <h2 id={`t-${table.key}`}>{table.title}</h2>
      <BarChart table={table} />
      <div className="table-box">
        <table className="table table-compact">
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c.key} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {table.columns.map((c) => (
                  <td key={c.key}>{show(row[c.key], c.unit)}</td>
                ))}
              </tr>
            ))}
            {table.rows.length === 0 && (
              <tr>
                <td colSpan={table.columns.length} className="empty">
                  Nothing in these dates.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ReportsPage() {
  const { user } = useAuth();
  const tabs = REPORTS.filter((r) => !r.adminOnly || user.role === 'admin');
  const [type, setType] = useState('participation');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = { from: from || undefined, to: to || undefined };
  const { data, error, loading } = useApi(() => reportsApi.get(type, params), [type, from, to]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const report = data?.report;

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      saveFile(await reportsApi.exportCsv(type, params));
    } catch (err) {
      setExportError(err);
    }
    setExporting(false);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="page-sub">{user.role === 'admin' ? 'All events on Eventide.' : 'Only your own events.'} Pick dates to narrow a report, or leave them empty for all.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={exportCsv} disabled={exporting || !report}>
          Export CSV
        </button>
      </div>
      <div role="tablist" aria-label="Report" className="chips">
        {tabs.map((r) => (
          <button key={r.type} type="button" role="tab" className="chip" aria-selected={type === r.type} onClick={() => setType(r.type)}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="report-filters">
        <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        {(from || to) && (
          <button type="button" className="btn btn-plain btn-small" onClick={() => (setFrom(''), setTo(''))}>
            Clear dates
          </button>
        )}
      </div>
      <ErrorAlert error={exportError} />
      <ErrorAlert error={error} />
      <div role="tabpanel" aria-label={tabs.find((r) => r.type === type)?.label} aria-busy={loading} className="report-body">
        {report && (
          <>
            <dl className="stat-row">
              {report.totals.map((t) => (
                <div key={t.label} className="stat-tile">
                  <dt>{t.label}</dt>
                  <dd>{show(t.value, t.unit)}</dd>
                </div>
              ))}
            </dl>
            {report.tables.map((table) => (
              <ReportTable key={table.key} table={table} />
            ))}
          </>
        )}
      </div>
    </>
  );
}
