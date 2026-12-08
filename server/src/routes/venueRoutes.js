const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/eventSchemas');

function venueRoutes({ venueController }, { authenticate }) {
  const router = express.Router();
  router.use(authenticate);

  router.get('/', validate({ query: s.listVenuesQuery }), asyncHandler(venueController.list));
  router.get(
    '/schedule',
    authorize('organizer', 'admin'),
    validate({ query: s.scheduleQuery }),
    asyncHandler(venueController.schedule)
  );

  // Venue management — Admin only (FR-EV-08)
  router.post('/', authorize('admin'), validate({ body: s.createVenueBody }), asyncHandler(venueController.create));
  router.patch(
    '/:id',
    authorize('admin'),
    validate({ params: s.venueIdParams, body: s.updateVenueBody }),
    asyncHandler(venueController.update)
  );
  router.delete('/:id', authorize('admin'), validate({ params: s.venueIdParams }), asyncHandler(venueController.remove));
  return router;
}

module.exports = venueRoutes;
