// Runs once before all test files: rebuilds the Neon "test" branch from
// database/schema + database/seed so every run starts from the same state.
// `npm run test:combined` builds it from the single database/schema.sql and
// seed.sql instead, which proves the delivered creation script works.
module.exports = async function globalSetup() {
  process.env.NODE_ENV = 'test';
  const { resetDatabase } = require('../scripts/db-reset');
  await resetDatabase({ log: () => {}, combined: process.env.npm_lifecycle_event === 'test:combined' });
};
