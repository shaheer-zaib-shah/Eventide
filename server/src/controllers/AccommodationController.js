// HTTP layer for Module 9 accommodation. Rules live in AccommodationService and PaymentService.
const stay = ({ request, events }) => ({ ...request.toJSON(), events });

class AccommodationController {
  #accommodation;
  #payments;

  constructor({ accommodationService, paymentService }) {
    this.#accommodation = accommodationService;
    this.#payments = paymentService;
  }

  // GET /api/accommodation (Participant) — dates allowed, prices, places, own request
  overview = async (req, res) => {
    const { window, prices, freeTonight, request } = await this.#accommodation.overview(req.user);
    res.json({ window, prices, freeTonight, request: request?.toJSON() ?? null });
  };

  // POST /api/accommodation/requests (Participant) — FR-ACC-01
  request = async (req, res) => {
    const request = await this.#accommodation.request(req.user, req.body);
    res.status(201).json({ request: request.toJSON() });
  };

  // POST /api/accommodation/requests/:id/cancel (Participant)
  cancel = async (req, res) => {
    const request = await this.#accommodation.cancel(req.user, req.params.id);
    res.json({ request: request.toJSON() });
  };

  // GET /api/accommodation/requests/:id/payment (Participant) — FR-ACC-02, what to pay
  quote = async (req, res) => {
    const { request, amount, payments, payTo } = await this.#payments.quoteAccommodation(req.user, req.params.id);
    res.json({ request: request.toJSON(), amount, payTo, payments: payments.map((p) => p.toJSON()) });
  };

  // GET /api/accommodation/requests (Admin: all; Organizer: guests of own events)
  list = async (req, res) => {
    const list = await this.#accommodation.requests(req.user, req.validatedQuery);
    res.json({ requests: list.map(stay) });
  };

  // POST /api/accommodation/requests/:id/allocate (Admin) — FR-ACC-04
  allocate = async (req, res) => {
    const request = await this.#accommodation.allocate(req.user, req.params.id, req.body.roomId);
    res.json({ request: request.toJSON() });
  };

  // POST /api/accommodation/requests/:id/check-in and /check-out — FR-ACC-05
  checkIn = async (req, res) => {
    const request = await this.#accommodation.checkIn(req.user, req.params.id);
    res.json({ request: request.toJSON() });
  };

  checkOut = async (req, res) => {
    const request = await this.#accommodation.checkOut(req.user, req.params.id);
    res.json({ request: request.toJSON() });
  };

  // GET /api/rooms (Admin) — with guests tonight
  rooms = async (req, res) => {
    const { night, rooms } = await this.#accommodation.rooms(req.user);
    res.json({ night, rooms: rooms.map((r) => r.toJSON(night)) });
  };

  addRoom = async (req, res) => {
    const room = await this.#accommodation.addRoom(req.user, req.body);
    res.status(201).json({ room: room.toJSON() });
  };

  updateRoom = async (req, res) => {
    const room = await this.#accommodation.updateRoom(req.user, req.params.id, req.body);
    res.json({ room: room.toJSON() });
  };

  // GET / PUT /api/hostel (Admin) — prices and payment details
  hostel = async (req, res) => {
    res.json({ hostel: await this.#accommodation.hostel(req.user) });
  };

  updateHostel = async (req, res) => {
    res.json({ hostel: await this.#accommodation.updateHostel(req.user, req.body) });
  };
}

module.exports = AccommodationController;
