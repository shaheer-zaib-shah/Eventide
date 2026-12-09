const Room = require('./Room');
const { ValidationError } = require('../../errors');

const room = (over = {}) => new Room({ id: 1, name: 'B-201', type: 'double', capacity: 2, gender: 'female', taken: new Map([['2026-12-20', 1], ['2026-12-21', 2]]), ...over });

describe('Room', () => {
  test('capacity follows the type: Single 1, Double 2, Dormitory 3 to 12', () => {
    expect(Room.capacityFor('single', 5)).toBe(1);
    expect(Room.capacityFor('double')).toBe(2);
    expect(Room.capacityFor('dormitory')).toBe(8);
    expect(Room.capacityFor('dormitory', 12)).toBe(12);
    expect(() => Room.capacityFor('dormitory', 2)).toThrow(ValidationError);
    expect(() => Room.capacityFor('dormitory', 13)).toThrow(ValidationError);
  });

  test('free places per night', () => {
    const r = room();
    expect(r.freeOn('2026-12-19')).toBe(2);
    expect(r.freeOn('2026-12-20')).toBe(1);
    expect(r.freeOn('2026-12-21')).toBe(0);
  });

  test('fits only its own type and gender, with a place on every night (FR-ACC-03)', () => {
    const r = room();
    expect(r.fits({ type: 'double', gender: 'female' }, ['2026-12-19', '2026-12-20'])).toBe(true);
    expect(r.fits({ type: 'double', gender: 'female' }, ['2026-12-20', '2026-12-21'])).toBe(false);
    expect(r.fits({ type: 'double', gender: 'male' }, ['2026-12-19'])).toBe(false);
    expect(r.fits({ type: 'single', gender: 'female' }, ['2026-12-19'])).toBe(false);
    expect(room({ isActive: false }).fits({ type: 'double', gender: 'female' }, ['2026-12-19'])).toBe(false);
  });

  test('toJSON with a night shows guests and free places tonight', () => {
    expect(room().toJSON('2026-12-20')).toMatchObject({ name: 'B-201', guestsTonight: 1, freeTonight: 1 });
    expect(room({ isActive: false }).toJSON('2026-12-20').freeTonight).toBe(0);
  });
});
