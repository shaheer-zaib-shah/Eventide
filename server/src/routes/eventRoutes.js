const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/eventSchemas');

function eventRoutes({ eventController }, { authenticate, optionalAuthenticate }) {
  const router = express.Router();

  // Public (FR-EV-07); a logged-in organizer may also see their own drafts.
  router.get('/', validate({ query: s.browseQuery }), asyncHandler(eventController.browse));
  router.get('/:id', optionalAuthenticate, validate({ params: s.eventIdParams }), asyncHandler(eventController.show));

  // Organizer
  router.post(
    '/',
    authenticate,
    authorize('organizer'),
    validate({ body: s.createEventBody }),
    asyncHandler(eventController.create)
  );
  router.post(
    '/:id/rounds',
    authenticate,
    authorize('organizer', 'admin'),
    validate({ params: s.eventIdParams, body: s.createRoundBody }),
    asyncHandler(eventController.addRound)
  );
  return router;
}

module.exports = eventRoutes;
