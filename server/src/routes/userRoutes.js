const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/userSchemas');

function userRoutes({ userController }, { authenticate }) {
  const router = express.Router();
  router.use(authenticate); // every /api/users route needs a logged-in user

  // Own account — any role
  router.get('/me', asyncHandler(userController.me));
  router.patch('/me', validate({ body: s.updateProfileBody }), asyncHandler(userController.updateMe));
  router.post('/me/password', validate({ body: s.changePasswordBody }), asyncHandler(userController.changePassword));

  // User management — Admin only
  router.get('/', authorize('admin'), validate({ query: s.listUsersQuery }), asyncHandler(userController.list));
  router.post('/', authorize('admin'), validate({ body: s.createStaffBody }), asyncHandler(userController.createStaff));
  router.patch(
    '/:id/status',
    authorize('admin'),
    validate({ params: s.userIdParams, body: s.setStatusBody }),
    asyncHandler(userController.setStatus)
  );
  return router;
}

module.exports = userRoutes;
