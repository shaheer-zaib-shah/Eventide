const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/sponsorshipSchemas');

// Module 8, full paths under /api: /sponsorship-packages, /sponsorships, /deliverables
function sponsorshipRoutes({ sponsorshipController: c }, { authenticate }) {
  const router = express.Router();
  const sponsor = [authenticate, authorize('sponsor')];
  const manager = [authenticate, authorize('organizer', 'admin')];

  router.get('/sponsorship-packages', authenticate, validate({ query: s.packagesQuery }), asyncHandler(c.packages));
  router.patch('/sponsorship-packages/:id', authenticate, authorize('admin'), validate({ params: s.idParams, body: s.packageBody }), asyncHandler(c.updatePackage));

  router.post('/sponsorships', ...sponsor, validate({ body: s.chooseBody }), asyncHandler(c.choose));
  router.get('/sponsorships/mine', ...sponsor, asyncHandler(c.mine));
  router.get('/sponsorships', ...manager, validate({ query: s.listQuery }), asyncHandler(c.list));
  router.post('/sponsorships/:id/cancel', ...sponsor, validate({ params: s.idParams }), asyncHandler(c.cancel));
  router.get('/sponsorships/:id/payment', ...sponsor, validate({ params: s.idParams }), asyncHandler(c.quote));

  router.patch('/deliverables/:id', ...manager, validate({ params: s.idParams, body: s.deliverableBody }), asyncHandler(c.setDeliverable));
  return router;
}

module.exports = sponsorshipRoutes;
