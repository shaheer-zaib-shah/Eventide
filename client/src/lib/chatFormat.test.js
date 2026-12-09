import { describe, expect, test } from 'vitest';
import { chatTime, mergeMessages } from './chatFormat';

describe('chatTime', () => {
  test('time only today, date and time on other days', () => {
    const now = new Date('2031-03-12T12:00:00');
    expect(chatTime(new Date('2031-03-12T08:43:00').toISOString(), now)).toBe('08:43');
    expect(chatTime(new Date('2031-03-10T17:05:00').toISOString(), now)).toBe('10 Mar 17:05');
  });
});

describe('mergeMessages', () => {
  const m = (id, extra = {}) => ({ id, ...extra });
  test('older pages come first and overlaps take the latest copy', () => {
    const merged = mergeMessages([m(1), m(2), m(3, { deleted: false })], [m(3, { deleted: true }), m(4)]);
    expect(merged.map((x) => x.id)).toEqual([1, 2, 3, 4]);
    expect(merged[2].deleted).toBe(true);
  });

  test('works with nothing older or nothing at all', () => {
    expect(mergeMessages([], [m(5)])).toEqual([m(5)]);
    expect(mergeMessages([m(1)], [])).toEqual([m(1)]);
  });
});
