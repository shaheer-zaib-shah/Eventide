// HTTP layer for Module 8. Rules live in SponsorshipService and PaymentService.
class SponsorshipController {
  #sponsorships;
  #payments;

  constructor({ sponsorshipService, paymentService }) {
    this.#sponsorships = sponsorshipService;
    this.#payments = paymentService;
  }

  // GET /api/sponsorship-packages?eventId= — FR-SPN-01, UC-15 step 1
  packages = async (req, res) => {
    const packages = await this.#sponsorships.packages(req.validatedQuery.eventId ?? null);
    res.json({ packages: packages.map((p) => p.toJSON()) });
  };

  // PATCH /api/sponsorship-packages/:id (Admin) — FR-SPN-01
  updatePackage = async (req, res) => {
    const pkg = await this.#sponsorships.updatePackage(req.user, req.params.id, req.body);
    res.json({ package: pkg.toJSON() });
  };

  // POST /api/sponsorships (Sponsor) — FR-SPN-02
  choose = async (req, res) => {
    const sponsorship = await this.#sponsorships.choose(req.user, req.body);
    res.status(201).json({ sponsorship: sponsorship.toJSON() });
  };

  // GET /api/sponsorships/mine (Sponsor) — UC-16
  mine = async (req, res) => {
    const list = await this.#sponsorships.mine(req.user);
    res.json({ sponsorships: list.map((s) => s.toJSON()) });
  };

  // GET /api/sponsorships (Organizer: own events; Admin: all) — FR-SPN-04
  list = async (req, res) => {
    const list = await this.#sponsorships.forManager(req.user, req.validatedQuery);
    res.json({ sponsorships: list.map((s) => s.toJSON()) });
  };

  // POST /api/sponsorships/:id/cancel (Sponsor, before paying)
  cancel = async (req, res) => {
    const sponsorship = await this.#sponsorships.cancel(req.user, req.params.id);
    res.json({ sponsorship: sponsorship.toJSON() });
  };

  // GET /api/sponsorships/:id/payment (Sponsor) — UC-15 step 4, what to pay
  quote = async (req, res) => {
    const { sponsorship, amount, payments, payTo } = await this.#payments.quoteSponsorship(req.user, req.params.id);
    res.json({ sponsorship: sponsorship.toJSON(), amount, payTo, payments: payments.map((p) => p.toJSON()) });
  };

  // PATCH /api/deliverables/:id (Organizer of the event, Admin) — FR-SPN-04
  setDeliverable = async (req, res) => {
    const sponsorship = await this.#sponsorships.setDeliverable(req.user, req.params.id, req.body.status);
    res.json({ sponsorship: sponsorship.toJSON() });
  };
}

module.exports = SponsorshipController;
