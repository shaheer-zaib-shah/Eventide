// Reports with charts, tables, date filters and CSV export (FR-RPT-01..05).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedInAs, renderAt, USERS } from '../test/appHarness';

afterEach(() => vi.unstubAllGlobals());

const participation = {
  type: 'participation',
  title: 'Participation',
  from: null,
  to: null,
  scope: 'own',
  totals: [{ label: 'Confirmed registrations', value: 5 }],
  tables: [
    {
      key: 'byEvent',
      title: 'Per event',
      columns: [{ key: 'title', label: 'Event' }, { key: 'registrations', label: 'Registrations' }],
      rows: [{ title: 'Hackathon Sprint', registrations: 3 }, { title: 'FIFA Cup', registrations: 2 }],
    },
  ],
};

const venues = {
  ...participation,
  type: 'venues',
  totals: [],
  tables: [{ key: 'byVenueDay', title: 'Per venue and day', columns: [{ key: 'venue', label: 'Venue' }, { key: 'day', label: 'Day' }, { key: 'utilisation_pct', label: 'Utilisation %', unit: '%' }], rows: [{ venue: 'Lab 01', day: '2026-12-20', utilisation_pct: 25 }] }],
};

describe('reports page', () => {
  test('an organizer sees totals, a chart and the table; no hostel tab', async () => {
    loggedInAs(USERS.organizer, { 'GET /reports/participation': () => [200, { report: participation }] });
    renderAt('/reports');
    expect(await screen.findByText('Only your own events.', { exact: false })).toBeInTheDocument();
    expect(await screen.findByText('Confirmed registrations')).toBeInTheDocument();
    const chart = screen.getByRole('figure', { name: 'Per event: Registrations' });
    expect(within(chart).getByText('Hackathon Sprint')).toBeInTheDocument();
    expect(within(chart).getByText('3')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('FIFA Cup');
    expect(screen.queryByRole('tab', { name: 'Hostel' })).not.toBeInTheDocument();
  });

  test('switching report and picking dates asks the server again', async () => {
    const calls = loggedInAs(USERS.admin, {
      'GET /reports/participation': () => [200, { report: participation }],
      'GET /reports/venues': () => [200, { report: venues }],
    });
    renderAt('/reports');
    expect(await screen.findByRole('tab', { name: 'Hostel' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Venue use' }));
    expect(await screen.findByText('25%', { selector: '.bar-value' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('From'), '2026-12-01');
    expect(calls.some((c) => c.path === '/reports/venues?from=2026-12-01')).toBe(true);
  });

  test('a total of nothing is shown as PKR 0, not Free', async () => {
    const revenue = {
      ...participation,
      type: 'revenue',
      totals: [{ label: 'Verified', value: 500, unit: 'PKR' }, { label: 'Pending', value: 0, unit: 'PKR' }],
      tables: [],
    };
    loggedInAs(USERS.organizer, {
      'GET /reports/participation': () => [200, { report: participation }],
      'GET /reports/revenue': () => [200, { report: revenue }],
    });
    renderAt('/reports');
    await userEvent.click(await screen.findByRole('tab', { name: 'Revenue' }));
    expect(await screen.findByText('PKR 500')).toBeInTheDocument();
    expect(screen.getByText('PKR 0')).toBeInTheDocument();
    expect(screen.queryByText('Free')).not.toBeInTheDocument();
  });

  test('Export CSV downloads the file for the same report and dates', async () => {
    const calls = loggedInAs(USERS.admin, {
      'GET /reports/participation': (_body, path) =>
        path.includes('format=csv') ? [200, 'Participation\r\n', { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="eventide-participation.csv"' }] : [200, { report: participation }],
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderAt('/reports');
    await screen.findByText('Confirmed registrations');
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(calls.some((c) => c.path === '/reports/participation?format=csv')).toBe(true);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });
});
