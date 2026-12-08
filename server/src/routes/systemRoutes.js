const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');

function systemRoutes({ systemController }) {
  const router = express.Router();
  router.get('/health', asyncHandler(systemController.health));
  router.get('/settings/convention', asyncHandler(systemController.convention));
  return router;
}

module.exports = systemRoutes;
