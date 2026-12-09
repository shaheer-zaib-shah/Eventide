// ReportService with a fake repository (no database).
const ReportService = require('./ReportService');
const P = require('../models/users/permissions');
const { ForbiddenError, ValidationError, RuleViolationError } = require('../errors');

const admin = { getId: () => 1, can: () => true };
const organizer = { getId: () => 10, can: (p) => p === P.REPORT_VIEW_OWN };
const participant = { getId: () => 5, can: () => false };

function setup() {
  const repo = {
    participation: jest.fn(async () => ({
      byEvent: [{ event_id: 1, title: 'Hackathon', category: 'tech', day: '2026-12-20', registrations: 3, participants: 7 }, { event_id: 2, title: 'FIFA', category: 'gaming', day: '2026-12-21', registrations: 2, participants: 2 }],
      byCategory: [],
      byUniversity: [],
      byGender: [],
    })),
    venueUse: jest.fn(async () => [{ venue: 'Lab 01', day: '2026-12-20', booked_minutes: 180, utilisation_pct: 25 }]),
    revenue: jest.fn(async () => [
      { type: 'registration', status: 'verified', payments: 2, amount: 1800 },
      { type: 'sponsorship', status: 'verified', payments: 1, amount: 250000 },
      { type: 'accommodation', status: 'verified', payments: 1, amount: 2400 },
      { type: 'registration', status: 'pending', payments: 1, amount: 900 },
      { type: 'accommodation', status: 'refund_pending', payments: 1, amount: 1200 },
    ]),
    occupancy: jest.fn(async () => [{ night: '2026-12-20', guests: 3, places: 12 }]),
    stayRange: jest.fn(async () => ({ from: '2026-12-19', to: '2026-12-21' })),
    results: jest.fn(async () => [{ event_id: 1, title: 'Hackathon', place: 1, winner: 'Team Byte', score: 9.4 }]),
  };
  return { service: new ReportService({ reportRepository: repo }), repo };
}

const totals = (report) => Object.fromEntries(report.toJSON().totals.map((t) => [t.label, t.value]));

test('participation totals equal the confirmed registrations (FR-RPT-01)', async () => {
  const { service } = setup();
  expect(totals(await service.report(admin, 'participation'))).toEqual({ 'Confirmed registrations': 5, Participants: 9, Events: 2 });
});

test('an organizer\'s report is limited to their own events (FR-RPT-05)', async () => {
  const { service, repo } = setup();
  const report = await service.report(organizer, 'venues', { from: '2026-12-01', to: '2026-12-31' });
  expect(repo.venueUse).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-31', organizerId: 10 });
  expect(report.toJSON().scope).toBe('own');
  await service.report(admin, 'venues');
  expect(repo.venueUse).toHaveBeenLastCalledWith({ from: null, to: null, organizerId: null });
});

test('revenue: verified by type, plus pending and refund-pending totals (FR-RPT-03)', async () => {
  const { service } = setup();
  const report = await service.report(admin, 'revenue');
  expect(totals(report)).toEqual({ Verified: 254200, Pending: 900, 'Refund pending': 1200 });
  expect(report.tables[0].rows.map((r) => r.type)).toEqual(['registration', 'sponsorship', 'accommodation']);
  expect((await service.report(organizer, 'revenue')).tables[0].rows.map((r) => r.type)).toEqual(['registration', 'sponsorship']);
});

test('occupancy is the Admin\'s; with no dates it covers the stays on record', async () => {
  const { service, repo } = setup();
  await expect(service.report(organizer, 'occupancy')).rejects.toThrow(ForbiddenError);
  const report = await service.report(admin, 'occupancy');
  expect(repo.occupancy).toHaveBeenCalledWith({ from: '2026-12-19', to: '2026-12-21' });
  expect(report.tables[0].rows[0].occupancy_pct).toBe(25);
  await expect(service.report(admin, 'occupancy', { from: '2026-01-01', to: '2026-12-31' })).rejects.toThrow(RuleViolationError);
});

test('bad type, reversed dates and other roles are refused', async () => {
  const { service } = setup();
  await expect(service.report(admin, 'salaries')).rejects.toThrow(ValidationError);
  await expect(service.report(admin, 'results', { from: '2026-12-31', to: '2026-12-01' })).rejects.toThrow(ValidationError);
  await expect(service.report(participant, 'results')).rejects.toThrow(ForbiddenError);
});
