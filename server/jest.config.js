// Tests run against the Neon "test" branch (server/.env.test). Jest sets
// NODE_ENV=test, which makes src/config/env.js load .env.test.
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  testTimeout: 30000, // Neon may need a few seconds to wake a suspended compute
};
