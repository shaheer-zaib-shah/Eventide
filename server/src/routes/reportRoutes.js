const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/reportSchemas');

// Module 9: /api/reports/:type
function reportRoutes({ reportController: c }, { authenticate }) {
  const router = express.Router();
  router.get('/:type', authenticate, authorize('organizer', 'admin'), validate({ params: s.typeParams, query: s.reportQuery }), asyncHandler(c.report));
  return router;
}

module.exports = reportRoutes;
