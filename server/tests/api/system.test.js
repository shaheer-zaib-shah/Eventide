// The real app wired to the Neon "test" branch.
const request = require('supertest');
const buildContainer = require('../../src/container');
const createApp = require('../../src/app');

const container = buildContainer();
const app = createApp(container);

afterAll(() => container.db.end());

describe('GET /api/health', () => {
  test('200 with a live database answer and btree_gist installed', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db.btree_gist_installed).toBe(true);
    expect(Number.parseInt(res.body.db.server_version, 10)).toBeGreaterThanOrEqual(16);
  });

  test('sends security headers and a request ID', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff'); // helmet
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f]{8}$/);
  });

  test('CORS allows only the client origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

describe('GET /api/settings/convention', () => {
  test('returns the seeded convention', async () => {
    const res = await request(app).get('/api/settings/convention');
    expect(res.status).toBe(200);
    expect(res.body.convention).toEqual({
      name: 'NASCON 2027',
      startsOn: '2027-03-01',
      endsOn: '2027-03-07',
      seatHoldHours: 48,
    });
  });
});

describe('unknown API routes', () => {
  test('404 in the SDS error format', async () => {
    const res = await request(app).post('/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
  });
});
