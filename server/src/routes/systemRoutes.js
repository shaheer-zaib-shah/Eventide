const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const { updateSettingsBody } = require('../validation/userSchemas');

function systemRoutes({ systemController }, { authenticate }) {
  const router = express.Router();
  router.get('/health', asyncHandler(systemController.health));
  router.get('/settings', asyncHandler(systemController.settings));
  router.put(
    '/settings',
    authenticate,
    authorize('admin'),
    validate({ body: updateSettingsBody }),
    asyncHandler(systemController.updateSettings)
  );
  return router;
}

module.exports = systemRoutes;
