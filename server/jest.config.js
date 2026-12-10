// Tests run against the Neon "test" branch (server/.env.test). Jest sets
// NODE_ENV=test, which makes src/config/env.js load .env.test.
// Each test file sits beside the file it tests: src/**/X.test.js for the
// server code, database/schema/NNN_x.test.js for the SQL files.
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/scripts', '<rootDir>/../database'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  testTimeout: 30000, // Neon may need a few seconds to wake a suspended compute
};
