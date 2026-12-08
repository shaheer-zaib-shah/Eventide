const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');
const { signupBody, loginBody } = require('../validation/userSchemas');

function authRoutes({ authController }) {
  const router = express.Router();

  // Slows down password guessing from one address, on top of the per-account lock.
  const loginLimit = rateLimit({
    limit: 30,
    windowMs: 60_000,
    keyFn: (req) => req.ip,
    message: 'Too many login attempts from this device. Please wait a minute.',
  });

  router.post('/signup', validate({ body: signupBody }), asyncHandler(authController.signUp));
  router.post('/login', loginLimit, validate({ body: loginBody }), asyncHandler(authController.login));
  return router;
}

module.exports = authRoutes;
