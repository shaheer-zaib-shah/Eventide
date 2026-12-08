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

  // POST /api/events/:id/rounds (Organizer, own event) — FR-EV-05
  addRound = async (req, res) => {
    const event = await this.#eventService.addRound(req.user, req.params.id, req.body);
    res.status(201).json({ event: event.toPublicJSON() });
  };
}

module.exports = EventController;
