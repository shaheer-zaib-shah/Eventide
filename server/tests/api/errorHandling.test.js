// The central error handler, tested through real HTTP requests (NFR-08, SDS 7).
const express = require('express');
const request = require('supertest');
const requestId = require('../../src/middleware/requestId');
const asyncHandler = require('../../src/middleware/asyncHandler');
const { errorHandler, notFound } = require('../../src/middleware/errorHandler');
const { ConflictError } = require('../../src/errors');

// A small app with routes that fail in each way the real routes can.
function buildApp() {
  const app = express();
  app.use(requestId);
  app.use(express.json({ limit: '100kb' }));
  app.post('/api/echo', (req, res) => res.json(req.body));
  app.get('/api/conflict', () => {
    throw new ConflictError('Lab 01 is booked 09:00–12:00 by Speed Programming.', { field: 'startsAt' });
  });
  app.get('/api/bug', () => {
    throw new TypeError("Cannot read properties of undefined (reading 'secret')");
  });
  app.get(
    '/api/async-bug',
    asyncHandler(async () => {
      throw new Error('async failure');
    })
  );
  app.get('/api/db-unique', () => {
    throw Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), {
      code: '23505',
      constraint: 'users_email_key',
    });
  });
  app.get('/api/db-down', () => {
    throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  });
  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}

describe('central error handler', () => {
  const app = buildApp();
  let consoleError;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  test('AppError -> its status and the SDS error format with request ID', async () => {
    const res = await request(app).get('/api/conflict');
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'CONFLICT',
      message: 'Lab 01 is booked 09:00–12:00 by Speed Programming.',
      details: { field: 'startsAt' },
      requestId: res.headers['x-request-id'],
    });
  });

  test('malformed JSON -> 400 VALIDATION_FAILED', async () => {
    const res = await request(app).post('/api/echo').set('Content-Type', 'application/json').send('{"name": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.message).toBe('The request body is not valid JSON.');
  });

  test('body over 100 kB -> 400, not a crash', async () => {
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'x'.repeat(120 * 1024) }));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('The request body is too large.');
  });

  test('unexpected error -> generic 500 that leaks no internals', async () => {
    const res = await request(app).get('/api/bug');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('Something went wrong. Please try again.');
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(consoleError).toHaveBeenCalled(); // logged on the server
  });

  test('rejected promise in an async handler reaches the handler', async () => {
    const res = await request(app).get('/api/async-bug');
    expect(res.status).toBe(500);
  });

  test('server keeps serving after an unexpected error', async () => {
    await request(app).get('/api/bug');
    const res = await request(app).post('/api/echo').send({ ok: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  test('database unique violation -> 409 without the SQL text', async () => {
    const res = await request(app).get('/api/db-unique');
    expect(res.status).toBe(409);
    expect(res.body.error.message).not.toContain('duplicate key');
  });

  test('database unreachable -> 503', async () => {
    const res = await request(app).get('/api/db-down');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  test('unknown API route -> 404 in the same format', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
