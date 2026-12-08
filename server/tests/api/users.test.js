// Profile, password change and admin user management (FR-UM-03, 07, 08).
const request = require('supertest');
const h = require('../helpers');

const { app, container } = h.buildTestApp();
const db = container.db;
let admin;

afterAll(() => db.end());

beforeAll(async () => {
  admin = await h.adminToken(app);
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function newParticipant(overrides) {
  const data = h.participantData(overrides);
  const user = await h.signUp(app, data);
  const token = await h.login(app, data.email, data.password);
  return { data, user, token };
}

describe('own profile (FR-UM-08)', () => {
  test('GET /api/users/me returns the profile and the role menu', async () => {
    const { token, data } = await newParticipant();
    const res = await request(app).get('/api/users/me').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: data.email, role: 'participant' });
    expect(res.body.dashboard.title).toBe('Participant dashboard');
  });

  test('participant edits name, phone and university', async () => {
    const { token } = await newParticipant();
    const res = await request(app)
      .patch('/api/users/me')
      .set(auth(token))
      .send({ fullName: '  Hamza T.  ', phone: '0312-7654321', university: 'NUST' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ fullName: 'Hamza T.', phone: '0312-7654321', university: 'NUST' });
  });

  test('participant cannot set a company name -> 400', async () => {
    const { token } = await newParticipant();
    const res = await request(app).patch('/api/users/me').set(auth(token)).send({ companyName: 'X Corp' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('companyName');
  });

  test('role and e-mail cannot be changed through the profile -> 400', async () => {
    const { token } = await newParticipant();
    const res = await request(app).patch('/api/users/me').set(auth(token)).send({ role: 'admin' });
    expect(res.status).toBe(400);
  });

  test('empty change -> 400', async () => {
    const { token } = await newParticipant();
    const res = await request(app).patch('/api/users/me').set(auth(token)).send({});
    expect(res.status).toBe(400);
  });
});

describe('change password (FR-UM-08)', () => {
  test('wrong current password -> 400 on currentPassword', async () => {
    const { token } = await newParticipant();
    const res = await request(app)
      .post('/api/users/me/password')
      .set(auth(token))
      .send({ currentPassword: 'wrong-pass1', newPassword: 'newsecret456' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('currentPassword');
  });

  test('correct current password -> 204 and the new password works', async () => {
    const { token, data } = await newParticipant();
    const res = await request(app)
      .post('/api/users/me/password')
      .set(auth(token))
      .send({ currentPassword: data.password, newPassword: 'newsecret456' });
    expect(res.status).toBe(204);
    await expect(h.login(app, data.email, 'newsecret456')).resolves.toEqual(expect.any(String));
    const old = await request(app).post('/api/auth/login').send({ email: data.email, password: data.password });
    expect(old.status).toBe(401);
  });

  test('weak new password -> 400', async () => {
    const { token, data } = await newParticipant();
    const res = await request(app)
      .post('/api/users/me/password')
      .set(auth(token))
      .send({ currentPassword: data.password, newPassword: 'short1' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('newPassword');
  });
});

describe('admin creates staff accounts (FR-UM-03, FR-UM-07)', () => {
  test('admin creates a judge -> 201; the judge can log in', async () => {
    const email = h.uniqueEmail('judge');
    const res = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ role: 'judge', fullName: 'Dr. Imran', email, password: 'judge12345' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('judge');
    const token = await h.login(app, email, 'judge12345');
    const me = await request(app).get('/api/users/me').set(auth(token));
    expect(me.body.dashboard.menu.map((m) => m.label)).toContain('Score teams');
  });

  test('admin creates an organizer -> 201', async () => {
    const res = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ role: 'organizer', fullName: 'Sara Ahmed', email: h.uniqueEmail('org'), password: 'organize123' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('organizer');
  });

  test('admin cannot create a participant through this route -> 400', async () => {
    const res = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ role: 'participant', fullName: 'X Y', email: h.uniqueEmail('p'), password: 'secret123' });
    expect(res.status).toBe(400);
  });

  test('non-admin cannot create staff -> 403', async () => {
    const { token } = await newParticipant();
    const res = await request(app)
      .post('/api/users')
      .set(auth(token))
      .send({ role: 'judge', fullName: 'X Y', email: h.uniqueEmail('j'), password: 'secret123' });
    expect(res.status).toBe(403);
  });
});

describe('admin user list (FR-UM-07)', () => {
  test('search by name and filter by role', async () => {
    const unique = `Zubair${Date.now()}`;
    await newParticipant({ fullName: `${unique} Ali` });
    const res = await request(app).get(`/api/users?q=${unique}&role=participant`).set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.users[0].fullName).toBe(`${unique} Ali`);
    expect(res.body.users[0]).not.toHaveProperty('passwordHash');
  });

  test('% in the search is literal, not a wildcard', async () => {
    const res = await request(app).get('/api/users?q=%25').set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  test('paging: pageSize limits rows, total counts all matches', async () => {
    const res = await request(app).get('/api/users?pageSize=2&page=1').set(auth(admin));
    expect(res.body.users.length).toBeLessThanOrEqual(2);
    expect(res.body.total).toBeGreaterThan(2);
  });

  test('invalid filter -> 400', async () => {
    const res = await request(app).get('/api/users?role=visitor').set(auth(admin));
    expect(res.status).toBe(400);
  });
});

describe('deactivate / reactivate (FR-UM-07)', () => {
  test('deactivated user cannot log in -> 401 "Account disabled"; reactivated can', async () => {
    const { user, data } = await newParticipant();
    const off = await request(app).patch(`/api/users/${user.id}/status`).set(auth(admin)).send({ isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.user.isActive).toBe(false);

    const denied = await request(app).post('/api/auth/login').send({ email: data.email, password: data.password });
    expect(denied.status).toBe(401);
    expect(denied.body.error.message).toBe('Account disabled');

    await request(app).patch(`/api/users/${user.id}/status`).set(auth(admin)).send({ isActive: true });
    await expect(h.login(app, data.email, data.password)).resolves.toEqual(expect.any(String));
  });

  test('a deactivated user is shut out at once, even with a valid token', async () => {
    const { user, token } = await newParticipant();
    await request(app).patch(`/api/users/${user.id}/status`).set(auth(admin)).send({ isActive: false });
    const res = await request(app).get('/api/users/me').set(auth(token));
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Account disabled');
  });

  test('wrong password on a disabled account still says "Invalid email or password"', async () => {
    const { user, data } = await newParticipant();
    await request(app).patch(`/api/users/${user.id}/status`).set(auth(admin)).send({ isActive: false });
    const res = await request(app).post('/api/auth/login').send({ email: data.email, password: 'wrong-pass1' });
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  test('admin cannot deactivate their own account -> 422', async () => {
    const me = await request(app).get('/api/users/me').set(auth(admin));
    const res = await request(app).patch(`/api/users/${me.body.user.id}/status`).set(auth(admin)).send({ isActive: false });
    expect(res.status).toBe(422);
  });

  test('unknown user -> 404', async () => {
    const res = await request(app).patch('/api/users/999999/status').set(auth(admin)).send({ isActive: false });
    expect(res.status).toBe(404);
  });
});

describe('platform settings (Admin)', () => {
  afterAll(() => request(app).put('/api/settings').set(auth(admin)).send({ seatHoldHours: 48 }));

  test('admin changes the seat-hold time', async () => {
    const res = await request(app).put('/api/settings').set(auth(admin)).send({ seatHoldHours: 24 });
    expect(res.status).toBe(200);
    expect(res.body.settings).toEqual({ seatHoldHours: 24 });
  });

  test.each([0, 169, 2.5, '48'])('seat-hold %p -> 400 on seatHoldHours', async (value) => {
    const res = await request(app).put('/api/settings').set(auth(admin)).send({ seatHoldHours: value });
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('seatHoldHours');
  });

  test('convention fields are not accepted (Eventide is not tied to one event) -> 400', async () => {
    const res = await request(app)
      .put('/api/settings')
      .set(auth(admin))
      .send({ seatHoldHours: 48, startsOn: '2027-03-01' });
    expect(res.status).toBe(400);
  });

  test('participant cannot change settings -> 403', async () => {
    const { token } = await newParticipant();
    const res = await request(app).put('/api/settings').set(auth(token)).send({ seatHoldHours: 24 });
    expect(res.status).toBe(403);
  });
});
