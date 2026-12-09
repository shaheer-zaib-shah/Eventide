const AccommodationAllocator = require('./AccommodationAllocator');
const Room = require('../models/accommodation/Room');

const nights = ['2026-12-19', '2026-12-20'];
const room = (name, gender, taken = {}, type = 'double', capacity = 2) => new Room({ id: name, name, type, capacity, gender, taken: new Map(Object.entries(taken)) });
const pick = (rooms, stay) => new AccommodationAllocator().pick(rooms, { type: 'double', nights, ...stay });

describe('AccommodationAllocator (FR-ACC-03)', () => {
  test('only male rooms free: a female request is not placed (wait-listed)', () => {
    expect(pick([room('A-201', 'male'), room('A-202', 'male')], { gender: 'female' })).toBeNull();
  });

  test('a room full on any night of the stay is skipped', () => {
    const full = room('B-201', 'female', { '2026-12-20': 2 });
    const free = room('B-202', 'female');
    expect(pick([full, free], { gender: 'female' }).name).toBe('B-202');
  });

  test('the fullest room that still fits is chosen, keeping other rooms empty', () => {
    const empty = room('B-201', 'female');
    const half = room('B-202', 'female', { '2026-12-19': 1, '2026-12-20': 1 });
    expect(pick([empty, half], { gender: 'female' }).name).toBe('B-202');
  });

  test('a tie goes to the lower room name', () => {
    expect(pick([room('B-210', 'female'), room('B-29', 'female')], { gender: 'female' }).name).toBe('B-29');
  });
});
