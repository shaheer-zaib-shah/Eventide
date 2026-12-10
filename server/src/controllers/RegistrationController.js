class RegistrationController {
  #registrationService;

  constructor({ registrationService }) {
    this.#registrationService = registrationService;
  }

  // POST /api/events/:id/registrations (Participant) — FR-REG-01..05, FR-REG-09
  register = async (req, res) => {
    const { registration, warning } = await this.#registrationService.register(req.user, req.params.id, req.body);
    res.status(201).json({ registration: registration.toJSON(), warning });
  };

  // GET /api/registrations/mine (Participant) — FR-REG-08
  mine = async (req, res) => {
    const registrations = await this.#registrationService.listMine(req.user);
    res.json({ registrations: registrations.map(({ registration, paymentUnderReview }) => ({ ...registration.toJSON(), paymentUnderReview })) });
  };

  // DELETE /api/registrations/:id (Participant: own entry or team leader) — FR-REG-07
  cancel = async (req, res) => {
    const { registration, refundDue } = await this.#registrationService.cancel(req.user, req.params.id);
    res.json({ registration: registration.toJSON(), refundDue });
  };

  // GET /api/events/:id/registrations?status= (own event's organizer, Admin) — FR-REG-08
  forEvent = async (req, res) => {
    const { event, registrations } = await this.#registrationService.listForEvent(req.user, req.params.id, {
      status: req.validatedQuery.status ?? null,
    });
    res.json({ event: event.toSummaryJSON(), registrations: registrations.map((r) => r.toJSON()) });
  };

  // GET /api/events/:id/registrations/export — CSV download (FR-REG-08)
  exportCsv = async (req, res) => {
    const { fileName, csv } = await this.#registrationService.exportCsv(req.user, req.params.id);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  };
}

module.exports = RegistrationController;
