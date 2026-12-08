const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/eventSchemas');
const { addEventRegistrationRoutes } = require('./registrationRoutes');

function eventRoutes(controllers, { authenticate, optionalAuthenticate }) {
  const { eventController } = controllers;
  const router = express.Router();

  const manage = [authenticate, authorize('organizer', 'admin')];

  // Public (FR-EV-07); a logged-in organizer may also see their own drafts.
  router.get('/', validate({ query: s.browseQuery }), asyncHandler(eventController.browse));
  router.get('/mine', ...manage, asyncHandler(eventController.mine));
  router.get('/:id', optionalAuthenticate, validate({ params: s.eventIdParams }), asyncHandler(eventController.show));

  // Organizer
  router.post(
    '/',
    authenticate,
    authorize('organizer'),
    validate({ body: s.createEventBody }),
    asyncHandler(eventController.create)
  );
  router.patch('/:id', ...manage, validate({ params: s.eventIdParams, body: s.updateEventBody }), asyncHandler(eventController.update));
  router.patch(
    '/:id/status',
    ...manage,
    validate({ params: s.eventIdParams, body: s.statusBody }),
    asyncHandler(eventController.changeStatus)
  );
  router.post(
    '/:id/rounds',
    ...manage,
    validate({ params: s.eventIdParams, body: s.createRoundBody }),
    asyncHandler(eventController.addRound)
  );
  router.patch(
    '/:id/rounds/:roundId',
    ...manage,
    validate({ params: s.roundParams, body: s.updateRoundBody }),
    asyncHandler(eventController.updateRound)
  );
  router.delete('/:id/rounds/:roundId', ...manage, validate({ params: s.roundParams }), asyncHandler(eventController.deleteRound));
  router.put(
    '/:id/rounds/:roundId/criteria',
    ...manage,
    validate({ params: s.roundParams, body: s.criteriaBody }),
    asyncHandler(eventController.setCriteria)
  );
  // Module 3: register for an event; organizers list and export registrations.
  addEventRegistrationRoutes(router, controllers, { authenticate });
  return router;
}

module.exports = eventRoutes;
