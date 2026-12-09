// Event model tests (Module 2), beside the file they test.

const TimeSlot = require('./TimeSlot');

const at = (time, day = '2030-03-12') => `${day}T${time}:00+05:00`;

const slot = (from, to) => new TimeSlot(at(from), at(to));

describe('TimeSlot', () => {
  test('overlap is start < other end AND other start < end', () => {
    expect(slot('09:00', '12:00').overlaps(slot('10:00', '13:00'))).toBe(true);
    expect(slot('09:00', '12:00').overlaps(slot('08:00', '09:30'))).toBe(true);
    expect(slot('09:00', '12:00').overlaps(slot('10:00', '11:00'))).toBe(true); // inside
  });

  test('back-to-back slots do not overlap', () => {
    expect(slot('09:00', '12:00').overlaps(slot('12:00', '13:00'))).toBe(false);
    expect(slot('12:00', '13:00').overlaps(slot('09:00', '12:00'))).toBe(false);
  });

  test('contains, validity and duration', () => {
    expect(slot('09:00', '18:00').contains(slot('09:00', '12:00'))).toBe(true);
    expect(slot('09:00', '18:00').contains(slot('17:00', '19:00'))).toBe(false);
    expect(slot('12:00', '09:00').isValid()).toBe(false);
    expect(slot('09:00', '12:30').durationMinutes()).toBe(210);
  });

  test('describe() shows local time, and both dates when the slot crosses midnight', () => {
    expect(slot('09:00', '12:00').describe('Asia/Karachi')).toBe('09:00–12:00 on 12 Mar 2030');
    const overnight = new TimeSlot(at('22:00'), at('02:00', '2030-03-13'));
    expect(overnight.describe('Asia/Karachi')).toBe('12 Mar 2030 22:00 – 13 Mar 2030 02:00');
  });

  test('rejects invalid dates', () => {
    expect(() => new TimeSlot('not a date', at('10:00'))).toThrow(TypeError);
  });
});

