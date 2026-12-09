const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const { singleFile } = require('../middleware/upload');
const Receipt = require('../models/payments/Receipt');
const s = require('../validation/paymentSchemas');

// /api/payments
function paymentRoutes({ paymentController }, { authenticate }) {
  const router = express.Router();
  const payer = [authenticate, authorize('participant', 'sponsor')];
  const reviewer = [authenticate, authorize('organizer', 'admin')];

  router.post(
    '/',
    ...payer,
    singleFile('receipt', { maxBytes: Receipt.MAX_BYTES }),
    validate({ body: s.submitBody }),
    asyncHandler(paymentController.submit)
  );
  router.get('/mine', ...payer, validate({ query: s.listQuery }), asyncHandler(paymentController.mine));
  router.get('/', ...reviewer, validate({ query: s.listQuery }), asyncHandler(paymentController.list));
  router.get('/:id', authenticate, validate({ params: s.paymentIdParams }), asyncHandler(paymentController.get));
  router.get('/:id/receipt', authenticate, validate({ params: s.paymentIdParams }), asyncHandler(paymentController.receipt));
  router.patch('/:id/verify', ...reviewer, validate({ params: s.paymentIdParams }), asyncHandler(paymentController.verify));
  router.patch('/:id/reject', ...reviewer, validate({ params: s.paymentIdParams, body: s.rejectBody }), asyncHandler(paymentController.reject));
  return router;
}

// GET /api/registrations/:id/payment — what to pay (nested under registrations).
function addRegistrationPaymentRoutes(router, { paymentController }, { authenticate }) {
  router.get('/:id/payment', authenticate, authorize('participant'), validate({ params: s.registrationIdParams }), asyncHandler(paymentController.quote));
}

module.exports = { paymentRoutes, addRegistrationPaymentRoutes };
