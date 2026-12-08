// Shared helpers for API tests on the Neon "test" branch.
const request = require('supertest');
const buildContainer = require('../src/container');
const createApp = require('../src/app');

let counter = 0;

// A unique e-mail per call, so test files never collide in the shared database.
function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${process.pid}.${Date.now()}.${counter}@test.pk`;
}

function buildTestApp() {
  const container = buildContainer();
  return { app: createApp(container), container };
}

const participantData = (overrides = {}) => ({
  role: 'participant',
  fullName: 'Hamza Tariq',
  email: uniqueEmail('participant'),
  password: 'secret123',
  gender: 'male',
  university: 'Bahria University',
  phone: '0300-1234567',
  ...overrides,
});

const sponsorData = (overrides = {}) => ({
  role: 'sponsor',
  fullName: 'Ayesha Khan',
  email: uniqueEmail('sponsor'),
  password: 'secret123',
  companyName: 'TechCorp',
  ...overrides,
});

async function signUp(app, data) {
  const res = await request(app).post('/api/auth/signup').send(data);
  if (res.status !== 201) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.user;
}

async function login(app, email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

function adminCredentials() {
  return { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD };
}

async function adminToken(app) {
  const { email, password } = adminCredentials();
  return login(app, email, password);
}

module.exports = {
  uniqueEmail,
  buildTestApp,
  participantData,
  sponsorData,
  signUp,
  login,
  adminCredentials,
  adminToken,
};
