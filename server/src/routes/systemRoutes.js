const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const { updateConventionBody } = require('../validation/userSchemas');

function systemRoutes({ systemController }, { authenticate }) {
  const router = express.Router();
  router.get('/health', asyncHandler(systemController.health));
  router.get('/settings/convention', asyncHandler(systemController.convention));
  router.put(
    '/settings/convention',
    authenticate,
    authorize('admin'),
    validate({ body: updateConventionBody }),
    asyncHandler(systemController.updateConvention)
  );
  return router;
}

module.exports = systemRoutes;
