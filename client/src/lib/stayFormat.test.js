import { describe, expect, test } from 'vitest';
import { addDays, nightsBetween, nightsText, stayDay, STAY_STATUS } from './stayFormat';

describe('stay formatting', () => {
  test('nights between dates, across months', () => {
    expect(nightsBetween('2026-12-19', '2026-12-22')).toBe(3);
    expect(nightsBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(nightsBetween('2026-12-22', '2026-12-19')).toBe(0);
    expect(nightsBetween('', '2026-12-19')).toBe(0);
  });

  test('adding days and naming them', () => {
    expect(addDays('2026-12-21', 1)).toBe('2026-12-22');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(stayDay('2026-12-19')).toBe('Sat, 19 Dec 2026');
    expect(nightsText(1)).toBe('1 night');
    expect(nightsText(2)).toBe('2 nights');
  });

  test('every request status has a label', () => {
    expect(Object.keys(STAY_STATUS)).toEqual(['pending_payment', 'waitlisted', 'allocated', 'checked_in', 'checked_out', 'cancelled']);
  });
});
