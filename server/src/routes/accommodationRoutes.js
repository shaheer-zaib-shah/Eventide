const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/accommodationSchemas');

// Module 9, full paths under /api: /accommodation, /rooms, /hostel
function accommodationRoutes({ accommodationController: c }, { authenticate }) {
  const router = express.Router();
  const participant = [authenticate, authorize('participant')];
  const staff = [authenticate, authorize('organizer', 'admin')];
  const admin = [authenticate, authorize('admin')];

  router.get('/accommodation', ...participant, asyncHandler(c.overview));
  router.post('/accommodation/requests', ...participant, validate({ body: s.requestBody }), asyncHandler(c.request));
  router.get('/accommodation/requests', ...staff, validate({ query: s.requestsQuery }), asyncHandler(c.list));
  router.post('/accommodation/requests/:id/cancel', ...participant, validate({ params: s.idParams }), asyncHandler(c.cancel));
  router.get('/accommodation/requests/:id/payment', ...participant, validate({ params: s.idParams }), asyncHandler(c.quote));
  router.post('/accommodation/requests/:id/allocate', ...admin, validate({ params: s.idParams, body: s.allocateBody }), asyncHandler(c.allocate));
  router.post('/accommodation/requests/:id/check-in', ...staff, validate({ params: s.idParams }), asyncHandler(c.checkIn));
  router.post('/accommodation/requests/:id/check-out', ...staff, validate({ params: s.idParams }), asyncHandler(c.checkOut));

  router.get('/rooms', ...admin, asyncHandler(c.rooms));
  router.post('/rooms', ...admin, validate({ body: s.roomBody }), asyncHandler(c.addRoom));
  router.patch('/rooms/:id', ...admin, validate({ params: s.idParams, body: s.roomChangesBody }), asyncHandler(c.updateRoom));

  router.get('/hostel', ...admin, asyncHandler(c.hostel));
  router.put('/hostel', ...admin, validate({ body: s.hostelBody }), asyncHandler(c.updateHostel));
  return router;
}

module.exports = accommodationRoutes;
