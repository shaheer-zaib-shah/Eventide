// Module 5 endpoints (SDS 8): judges, scoring, leaderboards, publishing and
// results. Mounted at /api, so the paths here are full.
const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/auth');
const s = require('../validation/judgingSchemas');

function judgingRoutes({ judgingController: c }, { authenticate, optionalAuthenticate }) {
  const router = express.Router();
  const staff = [authenticate, authorize('organizer', 'admin')];
  const judge = [authenticate, authorize('judge')];

  router.get('/judges', ...staff, asyncHandler(c.judges));
  router.get('/events/:id/judging', ...staff, validate({ params: s.eventParams }), asyncHandler(c.eventJudging));
  router.get('/events/:id/winners', optionalAuthenticate, validate({ params: s.eventParams }), asyncHandler(c.winners));
  router.post('/rounds/:id/judges', ...staff, validate({ params: s.roundParams, body: s.assignBody }), asyncHandler(c.assign));
  router.delete('/rounds/:id/judges/:judgeId', ...staff, validate({ params: s.roundJudgeParams }), asyncHandler(c.unassign));
  router.post('/rounds/:id/publish', ...staff, validate({ params: s.roundParams }), asyncHandler(c.publish));

  router.get('/judging/rounds', ...judge, asyncHandler(c.myRounds));
  router.get('/rounds/:id/sheet', ...judge, validate({ params: s.roundParams }), asyncHandler(c.sheet));
  router.put('/rounds/:id/scores/:registrationId', ...judge, validate({ params: s.roundEntryParams, body: s.scoresBody }), asyncHandler(c.saveScores));

  router.get('/rounds/:id/leaderboard', optionalAuthenticate, validate({ params: s.roundParams }), asyncHandler(c.leaderboard));
  router.get('/leaderboards', optionalAuthenticate, asyncHandler(c.leaderboards));
  router.get('/registrations/:id/results', authenticate, authorize('participant'), validate({ params: s.registrationParams }), asyncHandler(c.results));
  return router;
}

module.exports = judgingRoutes;
