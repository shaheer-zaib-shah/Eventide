// Module 6 endpoints (SDS 8): event chats. Mounted at /api, so the paths here
// are full. Every route needs a logged-in member; membership is checked in
// ChatService so each role's canJoinChat() decides.
const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const s = require('../validation/chatSchemas');

function chatRoutes({ chatController: c }, { authenticate }) {
  const router = express.Router();
  router.get('/chats', authenticate, asyncHandler(c.chats));
  router.get('/events/:id/chat', authenticate, validate({ params: s.eventParams, query: s.pageQuery }), asyncHandler(c.messages));
  router.get('/events/:id/chat/members', authenticate, validate({ params: s.eventParams }), asyncHandler(c.members));
  router.post('/events/:id/chat', authenticate, validate({ params: s.eventParams, body: s.sendBody }), asyncHandler(c.send));
  router.delete('/chat/:messageId', authenticate, validate({ params: s.messageParams }), asyncHandler(c.remove));
  return router;
}

module.exports = chatRoutes;
