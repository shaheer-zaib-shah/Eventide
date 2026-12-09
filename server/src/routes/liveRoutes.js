// Module 7 endpoints (SDS 8): the live stream and notifications. Mounted at /api.
const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');

const notificationParams = z.object({ id: z.coerce.number({ message: 'must be a notification ID' }).int('must be a notification ID').positive('must be a notification ID') });

function liveRoutes({ liveController: c }, { authenticate }) {
  const router = express.Router();
  router.post('/live/token', authenticate, asyncHandler(c.token));
  router.get('/live', asyncHandler(c.stream)); // the stream token in the URL is the authentication
  router.get('/notifications', authenticate, asyncHandler(c.list));
  router.post('/notifications/read-all', authenticate, asyncHandler(c.markAllRead));
  router.post('/notifications/:id/read', authenticate, validate({ params: notificationParams }), asyncHandler(c.markRead));
  return router;
}

module.exports = liveRoutes;
