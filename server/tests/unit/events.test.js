// Unit tests for the Module 2 models and VenueScheduler (no database: the
// repository is a fake passed through the constructor).
const TimeSlot = require('../../src/models/events/TimeSlot');
const Venue = require('../../src/models/events/Venue');
const Event = require('../../src/models/events/Event');
const { EventRound } = require('../../src/models/events/EventRound');
const VenueScheduler = require('../../src/services/VenueScheduler');
const { ConflictError, RuleViolationError, ValidationError } = require('../../src/errors');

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

describe('VenueScheduler', () => {
  const lab = new Venue({ id: 1, name: 'Lab 01', type: 'lab', capacity: 60, location: 'Block C' });
  const booking = (roundId, from, to, venueId = 1) => ({
    round_id: roundId,
    round_name: 'Main',
    event_id: 10 + roundId,
    event_title: `Event ${roundId}`,
    venue_id: venueId,
    starts_at: at(from),
    ends_at: at(to),
  });

  describe('findClash (loops over the venue\'s slots)', () => {
    const map = VenueScheduler.groupByVenue([booking(1, '09:00', '12:00'), booking(2, '14:00', '16:00'), booking(3, '10:00', '11:00', 2)]);

    test('finds the overlapping booking in the same venue', () => {
      expect(VenueScheduler.findClash(map, 1, slot('10:00', '13:00')).roundId).toBe(1);
      expect(VenueScheduler.findClash(map, 1, slot('15:00', '17:00')).roundId).toBe(2);
    });

    test('back-to-back and other venues do not clash', () => {
      expect(VenueScheduler.findClash(map, 1, slot('12:00', '14:00'))).toBeNull();
      expect(VenueScheduler.findClash(map, 3, slot('09:00', '12:00'))).toBeNull();
    });

    test('a round being moved does not clash with its own old slot', () => {
      expect(VenueScheduler.findClash(map, 1, slot('09:30', '11:30'), [1])).toBeNull();
    });
  });

  function schedulerWith({ venue = lab, bookings = [] } = {}) {
    const fakeRepo = {
      findById: async (id) => (venue && venue.id === id ? venue : null),
      bookingsNear: async () => bookings,
    };
    return new VenueScheduler({ venueRepository: fakeRepo });
  }

  const request = (overrides = {}) => ({
    venueId: 1,
    slot: slot('10:00', '13:00'),
    seats: 40,
    seatsLabel: '40 participants',
    ...overrides,
  });

  test('a free slot in a big enough venue returns the venue', async () => {
    await expect(schedulerWith().assertCanBook(request())).resolves.toBe(lab);
  });

  test('a clash -> ConflictError naming the event and time', async () => {
    const scheduler = schedulerWith({ bookings: [{ ...booking(1, '09:00', '12:00'), event_title: 'Speed Programming' }] });
    const err = await scheduler.assertCanBook(request()).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe('Lab 01 is booked 09:00–12:00 on 12 Mar 2030 by Speed Programming.');
  });

  test('a later round of the event is named in the clash', async () => {
    const scheduler = schedulerWith({ bookings: [{ ...booking(1, '09:00', '12:00'), round_name: 'Final' }] });
    const err = await scheduler.assertCanBook(request()).catch((e) => e);
    expect(err.message).toMatch(/by Event 1 \(Final\)\.$/);
  });

  test('over capacity -> RuleViolationError (422)', async () => {
    const err = await schedulerWith()
      .assertCanBook(request({ seats: 120, seatsLabel: '30 teams × 4' }))
      .catch((e) => e);
    expect(err).toBeInstanceOf(RuleViolationError);
    expect(err.message).toBe('Lab 01 seats 60, but this event needs 120 (30 teams × 4).');
  });

  test('unknown venue -> 400; archived venue -> 422', async () => {
    await expect(schedulerWith({ venue: null }).assertCanBook(request())).rejects.toBeInstanceOf(ValidationError);
    const archived = new Venue({ id: 1, name: 'Old Hall', type: 'hall', capacity: 99, location: 'X', isArchived: true });
    const err = await schedulerWith({ venue: archived }).assertCanBook(request()).catch((e) => e);
    expect(err).toBeInstanceOf(RuleViolationError);
    expect(err.message).toBe('Old Hall is archived and takes no new bookings.');
  });
});
