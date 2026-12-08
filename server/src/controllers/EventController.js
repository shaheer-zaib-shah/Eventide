class EventController {
  #eventService;

  constructor({ eventService }) {
    this.#eventService = eventService;
  }

  // GET /api/events?category=&q=&page=&pageSize= — public browse (FR-EV-07).
  browse = async (req, res) => {
    const { category, q, page, pageSize } = req.validatedQuery;
    const { events, total } = await this.#eventService.browse({
      category: category || null,
      q: q || null,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    res.json({ events: events.map((e) => e.toSummaryJSON()), page, pageSize, total });
  };

  // GET /api/events/mine — Organizer: own events (all statuses); Admin: all events.
  mine = async (req, res) => {
    const events = await this.#eventService.listManaged(req.user);
    res.json({ events: events.map((e) => e.toSummaryJSON()) });
  };

  // GET /api/events/:id — public unless still a draft.
  show = async (req, res) => {
    const event = await this.#eventService.getForViewer(req.params.id, req.user ?? null);
    res.json({ event: event.toPublicJSON() });
  };

  // POST /api/events (Organizer) — FR-EV-01..04
  create = async (req, res) => {
    const event = await this.#eventService.createEvent(req.user, req.body);
    res.status(201).json({ event: event.toPublicJSON() });
  };

  // PATCH /api/events/:id (own event) — FR-EV-06
  update = async (req, res) => {
    const event = await this.#eventService.updateEvent(req.user, req.params.id, req.body);
    res.json({ event: event.toPublicJSON() });
  };

  // PATCH /api/events/:id/status (own event) — FR-EV-10
  changeStatus = async (req, res) => {
    const event = await this.#eventService.changeStatus(req.user, req.params.id, req.body.status);
    res.json({ event: event.toPublicJSON() });
  };

  // PATCH /api/events/:id/rounds/:roundId — move or rename a round
  updateRound = async (req, res) => {
    const event = await this.#eventService.updateRound(req.user, req.params.id, req.params.roundId, req.body);
    res.json({ event: event.toPublicJSON() });
  };

  // DELETE /api/events/:id/rounds/:roundId (draft only)
  deleteRound = async (req, res) => {
    const event = await this.#eventService.deleteRound(req.user, req.params.id, req.params.roundId);
    res.json({ event: event.toPublicJSON() });
  };

  // PUT /api/events/:id/rounds/:roundId/criteria — weights must total 100
  setCriteria = async (req, res) => {
    const event = await this.#eventService.setCriteria(req.user, req.params.id, req.params.roundId, req.body.criteria);
    res.json({ event: event.toPublicJSON() });
  };

  // POST /api/events/:id/rounds (Organizer, own event) — FR-EV-05
  addRound = async (req, res) => {
    const event = await this.#eventService.addRound(req.user, req.params.id, req.body);
    res.status(201).json({ event: event.toPublicJSON() });
  };
}

module.exports = EventController;
