// Shared helpers for API tests on the Neon "test" branch.
const os = require('os');
const path = require('path');
const request = require('supertest');
const buildContainer = require('../src/container');
const LocalFileStore = require('../src/storage/LocalFileStore');
const createApp = require('../src/app');

let counter = 0;

// A unique e-mail per call, so test files never collide in the shared database.
function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${process.pid}.${Date.now()}.${counter}@test.pk`;
}

// Screenshots go to a temporary folder, never to the real bucket.
const TEST_FILES_DIR = path.join(os.tmpdir(), 'eventide-test-receipts');

function buildTestApp() {
  const container = buildContainer({ fileStore: new LocalFileStore({ dir: TEST_FILES_DIR }) });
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

// An Organizer or Judge created by the Admin (FR-UM-03), already logged in.
async function staffAccount(app, adminTok, role = 'organizer', fullName = 'Sana Malik') {
  const data = { role, fullName, email: uniqueEmail(role), password: 'staff12345' };
  const res = await request(app).post('/api/users').set('Authorization', 'Bearer ' + adminTok).send(data);
  if (res.status !== 201) throw new Error('staff account failed: ' + res.status + ' ' + JSON.stringify(res.body));
  return { user: res.body.user, token: await login(app, data.email, data.password) };
}

// A venue with a unique name, so test files never share bookings.
let venueCounter = 0;
async function newVenue(app, adminTok, overrides = {}) {
  venueCounter += 1;
  const data = { name: 'Test Lab ' + process.pid + '-' + Date.now() + '-' + venueCounter, type: 'lab', capacity: 60, location: 'Block C', ...overrides };
  const res = await request(app).post('/api/venues').set('Authorization', 'Bearer ' + adminTok).send(data);
  if (res.status !== 201) throw new Error('venue failed: ' + res.status + ' ' + JSON.stringify(res.body));
  return res.body.venue;
}

// '2030-03-12', '09:00' -> ISO time in Pakistan time (+05:00).
const at = (date, time) => date + 'T' + time + ':00+05:00';

module.exports = {
  staffAccount,
  newVenue,
  at,
  uniqueEmail,
  buildTestApp,
  participantData,
  sponsorData,
  signUp,
  login,
  adminCredentials,
  adminToken,
};
