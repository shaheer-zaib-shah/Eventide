// AccommodationService rules with a fake repository (no database).
const AccommodationService = require('./AccommodationService');
const AccommodationRequest = require('../models/accommodation/AccommodationRequest');
const Room = require('../models/accommodation/Room');
const P = require('../models/users/permissions');
const { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } = require('../errors');

const participant = { getId: () => 5, getGender: () => 'female', can: (p) => [P.ACCOMMODATION_REQUEST, P.PAYMENT_SUBMIT].includes(p) };
const organizer = (id) => ({ getId: () => id, can: (p) => [P.ACCOMMODATION_MANAGE, P.PAYMENT_VERIFY].includes(p) });
const admin = { getId: () => 1, can: () => true };

const stay = (over = {}) =>
  new AccommodationRequest({ id: 3, participant: { id: 5, name: 'Ayesha', gender: 'female' }, roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-22', pricePerNight: 1200, status: 'pending_payment', ...over });

function setup({ window = { earliestCheckIn: '2026-12-19', latestCheckOut: '2026-12-22', events: [] }, current = null, found = stay(), rooms = [], guestOf = true, waitlisted = [] } = {}) {
  const repo = {
    stayWindow: jest.fn(async () => window),
    prices: jest.fn(async () => ({ single: 2000, double: 1200, dormitory: 600 })),
    rooms: jest.fn(async () => rooms),
    currentRequestOf: jest.fn(async () => current),
    createRequest: jest.fn(async () => 3),
    findRequest: jest.fn(async () => found),
    findRoom: jest.fn(async (id) => rooms.find((r) => r.id === id) ?? null),
    cancel: jest.fn(),
    roomsForStay: jest.fn(async () => rooms),
    allocate: jest.fn(),
    setStatus: jest.fn(),
    checkIn: jest.fn(),
    checkOut: jest.fn(),
    lockRequest: jest.fn(),
    isGuestOf: jest.fn(async () => guestOf),
    waitlisted: jest.fn(async () => waitlisted),
    withTransaction: (fn) => fn('client'),
  };
  const notify = { notifyUsers: jest.fn(async () => 1) };
  const live = { publish: jest.fn() };
  const service = new AccommodationService({ accommodationRepository: repo, notificationService: notify, liveHub: live, clock: () => '2026-12-20' });
  return { service, repo, notify, live };
}

const room = (id, gender = 'female', taken = {}) => new Room({ id, name: `R-${id}`, type: 'double', capacity: 2, gender, taken: new Map(Object.entries(taken)) });

describe('requesting a stay (FR-ACC-01)', () => {
  test('inside the window it is saved and announced live', async () => {
    const { service, repo, live } = setup();
    await service.request(participant, { roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-22' });
    expect(repo.createRequest).toHaveBeenCalledWith({ participantId: 5, roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-22' });
    expect(live.publish).toHaveBeenCalledWith('hostel:1', 'rooms', {});
  });

  test('no confirmed registration: 422', async () => {
    const { service } = setup({ window: { earliestCheckIn: null, latestCheckOut: null, events: [] } });
    await expect(service.request(participant, { roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-20' })).rejects.toThrow(RuleViolationError);
  });

  test('a second active request: 409', async () => {
    const { service, repo } = setup({ current: stay() });
    await expect(service.request(participant, { roomType: 'single', checkIn: '2026-12-19', checkOut: '2026-12-20' })).rejects.toThrow(ConflictError);
    expect(repo.createRequest).not.toHaveBeenCalled();
  });

  test('only participants ask', async () => {
    const { service } = setup();
    await expect(service.request(organizer(10), { roomType: 'double', checkIn: '2026-12-19', checkOut: '2026-12-20' })).rejects.toThrow(ForbiddenError);
  });

  test('a request with a room cannot be withdrawn by the guest', async () => {
    const { service } = setup({ found: stay({ status: 'allocated' }) });
    await expect(service.cancel(participant, 3)).rejects.toThrow(RuleViolationError);
  });
});

describe('placing a paid stay (FR-ACC-03)', () => {
  test('a fitting room is allocated automatically', async () => {
    const { service, repo } = setup({ rooms: [room(1, 'male'), room(2)] });
    expect(await service.placePaid(3, 'client')).toEqual({ status: 'allocated', roomName: 'R-2' });
    expect(repo.allocate).toHaveBeenCalledWith(3, 2, null, 'client');
  });

  test('only male rooms free: a female request is WAITLISTED', async () => {
    const { service, repo } = setup({ rooms: [room(1, 'male')] });
    expect(await service.placePaid(3, 'client')).toEqual({ status: 'waitlisted', roomName: null });
    expect(repo.setStatus).toHaveBeenCalledWith(3, 'waitlisted', 'client');
    expect(repo.allocate).not.toHaveBeenCalled();
  });

  test('manual allocation is the Admin\'s and needs a paid stay', async () => {
    const { service } = setup({ rooms: [room(2)] });
    await expect(service.allocate(organizer(10), 3, 2)).rejects.toThrow(ForbiddenError);
    await expect(service.allocate(admin, 3, 2)).rejects.toThrow('This stay is not paid yet.');
  });

  test('the Admin places a wait-listed guest and the guest is told', async () => {
    const { service, repo, notify } = setup({ rooms: [room(2)], found: stay({ status: 'waitlisted' }) });
    await service.allocate(admin, 3, 2);
    expect(repo.allocate).toHaveBeenCalledWith(3, 2, 1, 'client');
    expect(notify.notifyUsers).toHaveBeenCalledWith([5], expect.objectContaining({ kind: 'room_allocated' }));
  });
});

describe('check-in and check-out (FR-ACC-05)', () => {
  const withRoom = (status) => stay({ status, allocation: { id: 8, room: { id: 2, name: 'R-2' } } });

  test('the organizer of one of the guest\'s events records it; another organizer gets 404', async () => {
    const mine = setup({ found: withRoom('allocated') });
    await mine.service.checkIn(organizer(10), 3);
    expect(mine.repo.checkIn).toHaveBeenCalledWith(3, 10);

    const other = setup({ found: withRoom('allocated'), guestOf: false });
    await expect(other.service.checkIn(organizer(11), 3)).rejects.toThrow(NotFoundError);
  });

  test('check-out frees the place, then wait-listed guests of that type are placed', async () => {
    const { service, repo, notify } = setup({ found: withRoom('checked_in'), waitlisted: [4], rooms: [room(2)] });
    repo.findRequest.mockImplementation(async (id) => (id === 4 ? stay({ id: 4, status: 'waitlisted', participant: { id: 6, gender: 'female' } }) : withRoom('checked_in')));
    await service.checkOut(admin, 3);
    expect(repo.checkOut).toHaveBeenCalledWith(8, 1);
    expect(repo.allocate).toHaveBeenCalledWith(4, 2, null, 'client');
    expect(notify.notifyUsers).toHaveBeenCalledWith([6], expect.objectContaining({ kind: 'room_allocated' }));
  });

  test('only a checked-in guest checks out', async () => {
    const { service } = setup({ found: withRoom('allocated') });
    await expect(service.checkOut(admin, 3)).rejects.toThrow(RuleViolationError);
  });
});

describe('who sees what', () => {
  test('the Admin sees every request; an organizer only guests of their events', async () => {
    const { service, repo } = setup();
    repo.listRequests = jest.fn(async () => []);
    await service.requests(admin);
    expect(repo.listRequests).toHaveBeenLastCalledWith({ status: null, roomType: null });
    await service.requests(organizer(10));
    expect(repo.listRequests).toHaveBeenLastCalledWith({ status: null, roomType: null, organizerId: 10 });
  });

  test('rooms, prices and payment details are the Admin\'s', async () => {
    const { service } = setup();
    await expect(service.rooms(organizer(10))).rejects.toThrow(ForbiddenError);
    await expect(service.addRoom(organizer(10), { name: 'X', type: 'single', gender: 'male' })).rejects.toThrow(ForbiddenError);
  });
});
