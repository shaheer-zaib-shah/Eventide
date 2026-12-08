// Sign-up, login, account lock and tokens (FR-UM-01..06, FR-UM-09, BR-15).
const request = require('supertest');
const jwt = require('jsonwebtoken');
const h = require('../helpers');

const { app, container } = h.buildTestApp();
const db = container.db;

afterAll(() => db.end());

describe('POST /api/auth/signup', () => {
  test('participant with valid form -> 201, active, can log in at once (FR-UM-01)', async () => {
    const data = h.participantData();
    const res = await request(app).post('/api/auth/signup').send(data);
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'participant', email: data.email, isActive: true, university: 'Bahria University' });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    await expect(h.login(app, data.email, data.password)).resolves.toEqual(expect.any(String));
  });

  test('sponsor with company name -> 201', async () => {
    const res = await request(app).post('/api/auth/signup').send(h.sponsorData());
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'sponsor', companyName: 'TechCorp' });
  });

  test('password is stored as a bcrypt hash with cost 10 (NFR-03)', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    const { rows } = await db.query('SELECT password_hash FROM users WHERE email = $1', [data.email]);
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$10\$/);
    expect(rows[0].password_hash).not.toContain(data.password);
  });

  test('existing e-mail, any letter case -> 409 "Email already registered" (FR-UM-02)', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...h.participantData(), email: data.email.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Email already registered');
  });

  test('two sign-ups racing for one e-mail -> one 201, one 409 (database unique index)', async () => {
    const email = h.uniqueEmail('race');
    const [a, b] = await Promise.all([
      request(app).post('/api/auth/signup').send(h.participantData({ email })),
      request(app).post('/api/auth/signup').send(h.participantData({ email })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  test('password "abc" -> 400 with a field message (FR-UM-02)', async () => {
    const res = await request(app).post('/api/auth/signup').send(h.participantData({ password: 'abc' }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.field).toBe('password');
    expect(res.body.error.details.fields.password).toBe('must be at least 8 characters');
  });

  test('password without a digit -> 400', async () => {
    const res = await request(app).post('/api/auth/signup').send(h.participantData({ password: 'onlyletters' }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.password).toBe('must contain at least one digit');
  });

  test('invalid e-mail -> 400', async () => {
    const res = await request(app).post('/api/auth/signup').send(h.participantData({ email: 'not-an-email' }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.email).toBe('must be a valid e-mail address');
  });

  test.each(['judge', 'organizer', 'admin'])('sign-up as %s -> 400 (FR-UM-03, BR-15)', async (role) => {
    const res = await request(app).post('/api/auth/signup').send(h.participantData({ role }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.role).toBe('You can only sign up as a Participant or Sponsor.');
  });

  test('participant without university -> 400 naming the field', async () => {
    const data = h.participantData();
    delete data.university;
    const res = await request(app).post('/api/auth/signup').send(data);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.university).toBe('is required');
  });

  test('sponsor without company name -> 400', async () => {
    const data = h.sponsorData();
    delete data.companyName;
    const res = await request(app).post('/api/auth/signup').send(data);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.companyName).toBe('is required');
  });
});

describe('POST /api/auth/login', () => {
  let account;

  beforeAll(async () => {
    account = h.participantData();
    await h.signUp(app, account);
  });

  test('correct credentials -> 200 with an 8-hour JWT holding user ID and role (FR-UM-04)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: account.email, password: account.password });
    expect(res.status).toBe(200);
    const payload = jwt.decode(res.body.token);
    expect(payload.role).toBe('participant');
    expect(Number(payload.sub)).toBe(res.body.user.id);
    expect(payload.exp - payload.iat).toBe(8 * 60 * 60);
    expect(res.body.dashboard.menu[0]).toEqual({ label: 'Dashboard', path: '/participant' });
  });

  test('e-mail is matched without regard to letter case', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: account.email.toUpperCase(), password: account.password });
    expect(res.status).toBe(200);
  });

  test('wrong password and unknown e-mail give the same 401 message (FR-UM-04)', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ email: account.email, password: 'wrong-pass1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: h.uniqueEmail('nobody'), password: 'wrong-pass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe('Invalid email or password');
    expect(unknown.body.error.message).toBe('Invalid email or password');
  });

  test('SQL injection text in the e-mail is treated as data (NFR-04)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: "' OR '1'='1' --", password: 'x' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  test('empty body -> 400 naming both fields', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fields)).toEqual(['email', 'password']);
  });
});

describe('account lock (FR-UM-05)', () => {
  test('5 failures lock the account; 6th attempt with the right password -> 401 locked', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    const attempt = (password) => request(app).post('/api/auth/login').send({ email: data.email, password });

    for (let i = 1; i <= 4; i += 1) {
      const res = await attempt('wrong-pass1');
      expect(res.body.error.message).toBe('Invalid email or password');
    }
    const fifth = await attempt('wrong-pass1');
    expect(fifth.status).toBe(401);
    expect(fifth.body.error.message).toBe('Account locked, try again in 15 minutes');

    const sixth = await attempt(data.password);
    expect(sixth.status).toBe(401);
    expect(sixth.body.error.message).toMatch(/^Account locked, try again in 1[45] minutes$/);
    expect(sixth.body.error.details.reason).toBe('ACCOUNT_LOCKED');
  });

  test('after the lock ends, the right password works and the counter resets', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/auth/login').send({ email: data.email, password: 'wrong-pass1' });
    }
    // Move the lock into the past instead of waiting 15 minutes.
    await db.query(`UPDATE users SET locked_until = now() - interval '1 second' WHERE email = $1`, [data.email]);

    const res = await request(app).post('/api/auth/login').send({ email: data.email, password: data.password });
    expect(res.status).toBe(200);
    const { rows } = await db.query('SELECT failed_logins, locked_until FROM users WHERE email = $1', [data.email]);
    expect(rows[0]).toEqual({ failed_logins: 0, locked_until: null });
  });

  test('a successful login resets the failure counter', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    for (let i = 0; i < 3; i += 1) {
      await request(app).post('/api/auth/login').send({ email: data.email, password: 'wrong-pass1' });
    }
    await h.login(app, data.email, data.password);
    const { rows } = await db.query('SELECT failed_logins FROM users WHERE email = $1', [data.email]);
    expect(rows[0].failed_logins).toBe(0);
  });
});

describe('tokens and protected routes (FR-UM-06, FR-UM-09)', () => {
  test('no token -> 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Please log in.');
  });

  test('token older than 8 hours -> 401 "session has expired"', async () => {
    const data = h.participantData();
    const user = await h.signUp(app, data);
    const nineHoursAgo = Math.floor(Date.now() / 1000) - 9 * 3600;
    const expired = jwt.sign({ sub: String(user.id), role: 'participant', iat: nineHoursAgo, exp: nineHoursAgo + 8 * 3600 }, process.env.JWT_SECRET);
    const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Your session has expired. Please log in again.');
  });

  test('token signed with another secret -> 401', async () => {
    const forged = jwt.sign({ sub: '1', role: 'admin' }, 'not-the-server-secret');
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  test('participant calling an admin route -> 403', async () => {
    const data = h.participantData();
    await h.signUp(app, data);
    const token = await h.login(app, data.email, data.password);
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
