const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/registrationSchemas');
const { addRegistrationPaymentRoutes } = require('./paymentRoutes');

// /api/registrations — a participant's own registrations.
function registrationRoutes(controllers, { authenticate }) {
  const { registrationController } = controllers;
  const router = express.Router();
  const participant = [authenticate, authorize('participant')];

  router.get('/mine', ...participant, asyncHandler(registrationController.mine));
  router.delete('/:id', ...participant, validate({ params: s.registrationIdParams }), asyncHandler(registrationController.cancel));
  addRegistrationPaymentRoutes(router, controllers, { authenticate });
  return router;
}

// Registration routes nested under /api/events/:id.
function addEventRegistrationRoutes(router, { registrationController }, { authenticate }) {
  router.post(
    '/:id/registrations',
    authenticate,
    authorize('participant'),
    validate({ params: s.eventIdParams, body: s.registerBody }),
    asyncHandler(registrationController.register)
  );
  router.get(
    '/:id/registrations',
    authenticate,
    authorize('organizer', 'admin'),
    validate({ params: s.eventIdParams, query: s.eventRegistrationsQuery }),
    asyncHandler(registrationController.forEvent)
  );
  router.get(
    '/:id/registrations/export',
    authenticate,
    authorize('organizer', 'admin'),
    validate({ params: s.eventIdParams }),
    asyncHandler(registrationController.exportCsv)
  );
}

module.exports = { registrationRoutes, addEventRegistrationRoutes };
