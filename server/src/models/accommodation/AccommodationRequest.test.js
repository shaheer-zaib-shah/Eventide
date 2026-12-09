const AccommodationRequest = require('./AccommodationRequest');
const { RuleViolationError, ValidationError } = require('../../errors');

const window = { earliestCheckIn: '2026-12-19', latestCheckOut: '2026-12-22' }; // events on 20 and 21 Dec

describe('AccommodationRequest', () => {
  test('nights and the nightly charge (FR-ACC-02: Double at Rs 1,200 for 2 nights = Rs 2,400)', () => {
    expect(AccommodationRequest.nightsBetween('2026-12-20', '2026-12-22')).toBe(2);
    expect(AccommodationRequest.charge(1200, '2026-12-20', '2026-12-22')).toBe(2400);
    expect(AccommodationRequest.nightsOf('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  test('stay dates: from the day before the first event to noon the day after the last', () => {
    expect(() => AccommodationRequest.checkDates(window, '2026-12-19', '2026-12-22')).not.toThrow();
    expect(() => AccommodationRequest.checkDates(window, '2026-12-18', '2026-12-21')).toThrow(/check in from 2026-12-19/);
    expect(() => AccommodationRequest.checkDates(window, '2026-12-20', '2026-12-23')).toThrow(/12:00 noon on 2026-12-22/);
    expect(() => AccommodationRequest.checkDates(window, '2026-12-20', '2026-12-20')).toThrow(ValidationError);
  });

  test('no confirmed registration: refused (FR-ACC-01)', () => {
    expect(() => AccommodationRequest.checkDates({ earliestCheckIn: null, latestCheckOut: null }, '2026-12-20', '2026-12-21')).toThrow(RuleViolationError);
  });

  test('only a request without a room can be withdrawn', () => {
    const make = (status) => new AccommodationRequest({ id: 1, participant: { id: 5 }, roomType: 'double', checkIn: '2026-12-20', checkOut: '2026-12-22', pricePerNight: 1200, status });
    expect(make('pending_payment').canBeCancelled()).toBe(true);
    expect(make('waitlisted').canBeCancelled()).toBe(true);
    expect(make('allocated').canBeCancelled()).toBe(false);
    expect(make('allocated').isActive()).toBe(true);
    expect(make('checked_out').isActive()).toBe(false);
    expect(make('pending_payment').toJSON()).toMatchObject({ nights: 2, amount: 2400 });
  });
});
