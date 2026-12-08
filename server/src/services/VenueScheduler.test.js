// Event model tests (Module 2), beside the file they test.

const TimeSlot = require('../models/events/TimeSlot');
const Venue = require('../models/events/Venue');
const VenueScheduler = require('./VenueScheduler');

const { ConflictError, RuleViolationError, ValidationError } = require('../errors');

const at = (time, day = '2030-03-12') => `${day}T${time}:00+05:00`;

const slot = (from, to) => new TimeSlot(at(from), at(to));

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

