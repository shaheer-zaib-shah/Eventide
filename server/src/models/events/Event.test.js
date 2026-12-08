// Event model tests (Module 2), beside the file they test.

const TimeSlot = require('./TimeSlot');
const Event = require('./Event');
const { EventRound } = require('./EventRound');

const at = (time, day = '2030-03-12') => `${day}T${time}:00+05:00`;

const slot = (from, to) => new TimeSlot(at(from), at(to));

describe('Event', () => {
  const base = {
    id: 1,
    organizer: { id: 7, name: 'Sana' },
    title: 'Speed Programming',
    category: 'tech',
    type: 'team',
    minTeamSize: 2,
    maxTeamSize: 4,
    maxEntries: 30,
    window: slot('09:00', '18:00'),
  };

  test('seats needed: teams × biggest team, or participants', () => {
    expect(new Event(base).seatsNeeded()).toBe(120);
    expect(new Event(base).describeSeats()).toBe('30 teams × 4');
    expect(Event.seatsNeeded({ type: 'individual', maxEntries: 40 })).toBe(40);
    expect(Event.describeSeats({ type: 'individual', maxEntries: 40 })).toBe('40 participants');
  });

  test('status flow DRAFT -> PUBLISHED -> ONGOING -> COMPLETED, or CANCELLED', () => {
    const draft = new Event({ ...base, status: 'draft' });
    expect(draft.canMoveTo('published')).toBe(true);
    expect(draft.canMoveTo('ongoing')).toBe(false);
    expect(new Event({ ...base, status: 'published' }).canMoveTo('ongoing')).toBe(true);
    expect(new Event({ ...base, status: 'ongoing' }).canMoveTo('completed')).toBe(true);
    expect(new Event({ ...base, status: 'ongoing' }).canMoveTo('cancelled')).toBe(true);
    expect(new Event({ ...base, status: 'completed' }).canMoveTo('cancelled')).toBe(false);
    expect(new Event({ ...base, status: 'cancelled' }).isEditable()).toBe(false);
  });

  test('registration is open only while PUBLISHED and before the first round', () => {
    const before = new Date(at('08:00'));
    const after = new Date(at('09:30'));
    expect(new Event({ ...base, status: 'draft' }).isRegistrationOpen(before)).toBe(false);
    expect(new Event({ ...base, status: 'published' }).isRegistrationOpen(before)).toBe(true);
    expect(new Event({ ...base, status: 'published' }).isRegistrationOpen(after)).toBe(false);
  });

  test('isOwnedBy compares the organizer id', () => {
    const event = new Event(base);
    expect(event.isOwnedBy({ getId: () => 7 })).toBe(true);
    expect(event.isOwnedBy({ getId: () => 8 })).toBe(false);
  });
});

describe('EventRound criteria weights', () => {
  test('must add up to exactly 100', () => {
    expect(EventRound.weightsAreValid([{ weight: 50 }, { weight: 30 }, { weight: 20 }])).toBe(true);
    expect(EventRound.weightsAreValid([{ weight: 40 }, { weight: 25 }, { weight: 20 }])).toBe(false);
    expect(EventRound.weightsAreValid([{ weight: 33.33 }, { weight: 33.33 }, { weight: 33.34 }])).toBe(true);
    expect(EventRound.weightTotal([{ weight: 40 }, { weight: 25 }, { weight: 20 }])).toBe(85);
  });
});

