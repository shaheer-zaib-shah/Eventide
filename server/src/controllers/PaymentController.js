const Receipt = require('../models/payments/Receipt');
const { PAGE_SIZE } = require('../validation/paymentSchemas');

function filtersFrom(query) {
  const { page, ...filters } = query;
  return { ...filters, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
}

class PaymentController {
  #paymentService;

  constructor({ paymentService }) {
    this.#paymentService = paymentService;
  }

  // GET /api/registrations/:id/payment (Participant, payer) — UC-06 step 1
  quote = async (req, res) => {
    const { registration, amount, payments, payTo } = await this.#paymentService.quote(req.user, req.params.id);
    res.json({ registration: registration.toJSON(), amount, payTo, payments: payments.map((p) => p.toJSON()) });
  };

  // POST /api/payments (Participant, Sponsor; multipart with optional receipt) — FR-PAY-01, 02
  submit = async (req, res) => {
    const receipt = req.file ? Receipt.fromUpload(req.file) : null;
    const payment = await this.#paymentService.submit(req.user, req.body, receipt);
    res.status(201).json({ payment: payment.toJSON() });
  };

  // GET /api/payments/mine — FR-PAY-06
  mine = async (req, res) => {
    const { payments, total } = await this.#paymentService.listMine(req.user, filtersFrom(req.validatedQuery));
    res.json({ payments: payments.map((p) => p.toJSON()), total, pageSize: PAGE_SIZE });
  };

  // GET /api/payments (Organizer: own events; Admin: all) — FR-PAY-03, 06
  list = async (req, res) => {
    const { payments, total } = await this.#paymentService.listForReview(req.user, filtersFrom(req.validatedQuery));
    res.json({ payments: payments.map((p) => p.toJSON()), total, pageSize: PAGE_SIZE });
  };

  // GET /api/payments/:id
  get = async (req, res) => {
    const payment = await this.#paymentService.findOne(req.user, req.params.id);
    res.json({ payment: payment.toJSON() });
  };

  // GET /api/payments/:id/receipt — the screenshot, through the API so access is checked.
  receipt = async (req, res) => {
    const { fileName, mimeType, data } = await this.#paymentService.receipt(req.user, req.params.id);
    res.set('Content-Type', mimeType);
    res.set('Content-Disposition', `attachment; filename="${fileName}"`);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, max-age=300');
    res.send(data);
  };

  // PATCH /api/payments/:id/verify — FR-PAY-03, 04
  verify = async (req, res) => {
    const { payment, outcome } = await this.#paymentService.verify(req.user, req.params.id);
    res.json({ payment: payment.toJSON(), outcome });
  };

  // PATCH /api/payments/:id/reject — FR-PAY-03
  reject = async (req, res) => {
    const { payment, outcome } = await this.#paymentService.reject(req.user, req.params.id, req.body.reason);
    res.json({ payment: payment.toJSON(), outcome });
  };
}

module.exports = PaymentController;
