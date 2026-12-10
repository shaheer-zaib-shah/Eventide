const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');

// Module 10: /api/dashboard. No role check: every role has a dashboard, and it
// is always built for the user in the token, never for one named in the request.
function dashboardRoutes({ dashboardController: c }, { authenticate }) {
  const router = express.Router();
  router.get('/', authenticate, asyncHandler(c.show));
  return router;
}

module.exports = dashboardRoutes;
