// Hostel accommodation (SRS 3.9). The Admin runs the hostel: rooms, nightly
// prices, payment details, verifying stay payments and placing guests by hand
// (decision 2026-12-10). A participant confirmed in an event asks for a stay
// and pays; the verified payment calls placePaid(), which gives a room or
// wait-lists the request. Organizers check in and out the guests confirmed in
// their own events. Every change is pushed on the hostel:1 live channel.
const NotificationService = require('./NotificationService');
const AccommodationAllocator = require('./AccommodationAllocator');
const AccommodationRequest = require('../models/accommodation/AccommodationRequest');
const Room = require('../models/accommodation/Room');
const P = require('../models/users/permissions');
const { NO_LIVE } = require('../live/LiveUpdateHub');
const { NotFoundError, ForbiddenError, ConflictError, RuleViolationError, ValidationError } = require('../errors');

const S = AccommodationRequest.STATUS;
const HOSTEL_CHANNEL = 'hostel:1';

// Today's date in Pakistan time ('YYYY-MM-DD'), for "guests tonight".
const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(now);

class AccommodationService {
  #repo;
  #allocator;
  #notify;
  #live;
  #today;

  constructor({ accommodationRepository, accommodationAllocator = new AccommodationAllocator(), notificationService = NotificationService.NONE, liveHub = NO_LIVE, clock = today }) {
    this.#repo = accommodationRepository;
    this.#allocator = accommodationAllocator;
    this.#notify = notificationService;
    this.#live = liveHub;
    this.#today = clock;
  }

  // ---- participant (FR-ACC-01, FR-ACC-02) ------------------------------------------

  /** What the request page shows: the allowed dates, prices, places free tonight and the current request. */
  async overview(user) {
    if (!user.can(P.ACCOMMODATION_REQUEST)) throw new ForbiddenError('Only participants ask for accommodation.');
    const [window, prices, request, rooms] = await Promise.all([
      this.#repo.stayWindow(user.getId()),
      this.#repo.prices(),
      this.#repo.currentRequestOf(user.getId()),
      this.#repo.rooms({ night: this.#today(), includeClosed: false }),
    ]);
    const gender = user.getGender();
    const freeTonight = Object.fromEntries(Room.TYPES.map((type) => [type, rooms.filter((r) => r.type === type && r.gender === gender).reduce((sum, r) => sum + r.freeOn(this.#today()), 0)]));
    return { window, prices, freeTonight, request };
  }

  /** FR-ACC-01: no confirmed registration → 422; a second active request → 409. */
  async request(user, { roomType, checkIn, checkOut }) {
    if (!user.can(P.ACCOMMODATION_REQUEST)) throw new ForbiddenError('Only participants ask for accommodation.');
    if (!Room.TYPES.includes(roomType)) throw new ValidationError('roomType: must be single, double or dormitory', { field: 'roomType' });
    AccommodationRequest.checkDates(await this.#repo.stayWindow(user.getId()), checkIn, checkOut);
    const current = await this.#repo.currentRequestOf(user.getId());
    if (current?.isActive()) throw new ConflictError('You already have an active accommodation request. Withdraw it first to make another.');

    const id = await this.#repo.createRequest({ participantId: user.getId(), roomType, checkIn, checkOut });
    this.#changed();
    return this.#repo.findRequest(id);
  }

  /** Withdraw before a room is given (a wait-listed request's payment becomes a refund). */
  async cancel(user, requestId) {
    const request = await this.#repo.findRequest(requestId);
    if (!request || request.participantId !== user.getId()) throw new NotFoundError('Accommodation request not found.');
    if (!request.canBeCancelled()) {
      throw new RuleViolationError(request.isActive() ? 'A room is already given. Ask the Admin to cancel the stay.' : 'This request is already closed.');
    }
    await this.#repo.cancel(requestId);
    this.#changed(request.participantId);
    return this.#repo.findRequest(requestId);
  }

  /** The request a payment pays for: only the participant's own. */
  async payable(user, requestId) {
    const request = await this.#repo.findRequest(requestId);
    if (!request || request.participantId !== user.getId()) throw new NotFoundError('Accommodation request not found.');
    return request;
  }

  async lock(requestId, client) {
    return this.#repo.lockRequest(requestId, client);
  }

  async reload(requestId, client) {
    return this.#repo.findRequest(requestId, client);
  }

  /** Where hostel payments go (shown on the pay page). */
  async payTo() {
    const { paymentDetails } = await this.#repo.settings();
    return { organizerName: 'Eventide hostel (Admin)', paymentDetails };
  }

  // ---- allocation (FR-ACC-03, FR-ACC-04) -----------------------------------------------

  /**
   * Inside the payment's verify transaction: a room of the type, for the
   * guest's gender, free every night; else the request is wait-listed.
   * @returns {Promise<{ status: 'allocated' | 'waitlisted', roomName: string | null }>}
   */
  async placePaid(requestId, client) {
    const result = await this.#place(requestId, client);
    if (result.status === S.WAITLISTED) await this.#repo.setStatus(requestId, S.WAITLISTED, client);
    this.#changed();
    return result;
  }

  /** FR-ACC-04: the Admin puts a paid guest in a room (or moves them); the same checks apply. */
  async allocate(user, requestId, roomId) {
    this.#assertAdmin(user);
    const request = await this.#repo.findRequest(requestId);
    if (!request) throw new NotFoundError('Accommodation request not found.');
    if (![S.WAITLISTED, S.ALLOCATED].includes(request.status)) {
      throw new RuleViolationError(request.status === S.PENDING_PAYMENT ? 'This stay is not paid yet.' : 'Only a wait-listed or allocated guest can be placed in a room.');
    }
    const room = await this.#repo.findRoom(roomId);
    if (!room) throw new NotFoundError('Room not found.');
    await this.#repo.withTransaction((client) => this.#repo.allocate(requestId, roomId, user.getId(), client));
    const placed = await this.#repo.findRequest(requestId);
    await this.#notify.notifyUsers([placed.participantId], {
      kind: 'room_allocated',
      title: 'Room given',
      body: `Room ${room.name} is yours from ${placed.checkIn} to ${placed.checkOut}.`,
      link: '/participant/accommodation',
    });
    this.#changed(placed.participantId);
    return placed;
  }

  // ---- check-in / check-out (FR-ACC-05) ---------------------------------------------------

  async checkIn(user, requestId) {
    const request = await this.#manageable(user, requestId);
    if (request.status !== S.ALLOCATED) throw new RuleViolationError(request.status === S.CHECKED_IN ? 'This guest is already checked in.' : 'Only a guest with a room can check in.');
    await this.#repo.checkIn(requestId, user.getId());
    this.#changed(request.participantId);
    return this.#repo.findRequest(requestId);
  }

  /** Check-out frees the place; wait-listed guests of that type are then placed if they now fit. */
  async checkOut(user, requestId) {
    const request = await this.#manageable(user, requestId);
    if (request.status !== S.CHECKED_IN) throw new RuleViolationError('Only a checked-in guest can check out.');
    await this.#repo.checkOut(request.allocation.id, user.getId());
    this.#changed(request.participantId);
    await this.#fillWaitlist({ type: request.roomType, gender: request.participant.gender });
    return this.#repo.findRequest(requestId);
  }

  // ---- Admin: rooms, prices, payment details; organizers: own guests -------------------------

  /** Every room with its guests tonight: { night, rooms }. */
  async rooms(user) {
    this.#assertAdmin(user);
    const night = this.#today();
    return { night, rooms: await this.#repo.rooms({ night }) };
  }

  async addRoom(user, { name, type, capacity, gender }) {
    this.#assertAdmin(user);
    const id = await this.#repo.createRoom({ name, type, capacity: Room.capacityFor(type, capacity ?? null), gender });
    this.#changed();
    return this.#repo.findRoom(id);
  }

  /** Rename, resize a dormitory, or close / reopen a room. */
  async updateRoom(user, roomId, changes) {
    this.#assertAdmin(user);
    const room = await this.#repo.findRoom(roomId);
    if (!room) throw new NotFoundError('Room not found.');
    const capacity = changes.capacity === undefined ? room.capacity : Room.capacityFor(room.type, changes.capacity);
    await this.#repo.updateRoom(roomId, { name: changes.name ?? room.name, capacity, isActive: changes.isActive ?? room.isActive });
    this.#changed();
    return this.#repo.findRoom(roomId);
  }

  async hostel(user) {
    this.#assertAdmin(user);
    const [settings, prices] = await Promise.all([this.#repo.settings(), this.#repo.prices()]);
    return { ...settings, prices };
  }

  /** FR-ACC-02: new nightly prices apply to new requests only (each request keeps its own). */
  async updateHostel(user, { prices, paymentDetails }) {
    this.#assertAdmin(user);
    await this.#repo.withTransaction(async (client) => {
      if (prices) await this.#repo.updatePrices(prices, client);
      if (paymentDetails !== undefined) await this.#repo.updateSettings({ paymentDetails: paymentDetails.trim() }, client);
    });
    this.#changed();
    return this.hostel(user);
  }

  /** The Admin sees every request; an organizer the guests confirmed in their own events. */
  async requests(user, { status = null, roomType = null } = {}) {
    if (user.can(P.HOSTEL_MANAGE)) return this.#repo.listRequests({ status, roomType });
    if (user.can(P.ACCOMMODATION_MANAGE)) return this.#repo.listRequests({ status, roomType, organizerId: user.getId() });
    throw new ForbiddenError('You cannot see hostel guests.');
  }

  // ---- helpers ------------------------------------------------------------------------------

  async #place(requestId, client) {
    const request = await this.#repo.findRequest(requestId, client);
    const stay = { type: request.roomType, gender: request.participant.gender, nights: request.nightList() };
    const rooms = await this.#repo.roomsForStay(stay, client);
    const room = this.#allocator.pick(rooms, stay);
    if (!room) return { status: S.WAITLISTED, roomName: null };
    await this.#repo.allocate(requestId, room.id, null, client);
    return { status: S.ALLOCATED, roomName: room.name };
  }

  async #fillWaitlist({ type, gender }) {
    for (const requestId of await this.#repo.waitlisted({ type, gender })) {
      const placed = await this.#repo.withTransaction(async (client) => {
        await this.#repo.lockRequest(requestId, client);
        const current = await this.#repo.findRequest(requestId, client);
        if (current?.status !== S.WAITLISTED) return null;
        const result = await this.#place(requestId, client);
        return result.status === S.ALLOCATED ? { ...result, request: current } : null;
      });
      if (placed) {
        await this.#notify.notifyUsers([placed.request.participantId], {
          kind: 'room_allocated',
          title: 'Room given',
          body: `A place freed up: room ${placed.roomName} is yours from ${placed.request.checkIn} to ${placed.request.checkOut}.`,
          link: '/participant/accommodation',
        });
        this.#changed(placed.request.participantId);
      }
    }
  }

  // The Admin, or the organizer of an event the guest is confirmed in.
  async #manageable(user, requestId) {
    const request = await this.#repo.findRequest(requestId);
    if (!request) throw new NotFoundError('Accommodation request not found.');
    if (user.can(P.HOSTEL_MANAGE)) return request;
    if (user.can(P.ACCOMMODATION_MANAGE) && (await this.#repo.isGuestOf(request.participantId, user.getId()))) return request;
    if (user.can(P.ACCOMMODATION_MANAGE)) throw new NotFoundError('Accommodation request not found.');
    throw new ForbiddenError('Only the Admin or the guest\'s event organizer records check-in and check-out.');
  }

  #assertAdmin(user) {
    if (!user.can(P.HOSTEL_MANAGE)) throw new ForbiddenError('Only the Admin manages the hostel.');
  }

  // FR-ACC-03 "live room availability": a hint on the hostel channel, and the guest's own channel.
  #changed(participantId = null) {
    this.#live.publish(HOSTEL_CHANNEL, 'rooms', {});
    if (participantId) this.#live.publish(`user:${participantId}`, 'accommodation', {});
  }
}

AccommodationService.HOSTEL_CHANNEL = HOSTEL_CHANNEL;
AccommodationService.today = today;

module.exports = AccommodationService;
