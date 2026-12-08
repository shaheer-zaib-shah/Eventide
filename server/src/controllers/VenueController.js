class VenueController {
  #venueService;

  constructor({ venueService }) {
    this.#venueService = venueService;
  }

  // GET /api/venues — any logged-in user (organizers pick venues); archived ones only for the Admin.
  list = async (req, res) => {
    const includeArchived = req.validatedQuery.includeArchived === 'true' && req.user.getRole() === 'admin';
    const venues = await this.#venueService.list({ includeArchived });
    res.json({ venues: venues.map((v) => v.toPublicJSON()) });
  };

  // POST /api/venues (Admin)
  create = async (req, res) => {
    const venue = await this.#venueService.create(req.body);
    res.status(201).json({ venue: venue.toPublicJSON() });
  };

  // PATCH /api/venues/:id (Admin)
  update = async (req, res) => {
    const venue = await this.#venueService.update(req.params.id, req.body);
    res.json({ venue: venue.toPublicJSON() });
  };

  // DELETE /api/venues/:id (Admin) -> { deleted: true } or { archived: true }
  remove = async (req, res) => {
    res.json(await this.#venueService.remove(req.params.id));
  };

  // GET /api/venues/schedule?date=YYYY-MM-DD (Organizer, Admin) — FR-EV-09
  schedule = async (req, res) => {
    res.json(await this.#venueService.scheduleFor(req.validatedQuery.date));
  };
}

module.exports = VenueController;
