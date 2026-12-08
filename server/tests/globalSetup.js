// Runs once before all test files: rebuilds the Neon "test" branch from
// database/schema + database/seed so every run starts from the same state.
module.exports = async function globalSetup() {
  process.env.NODE_ENV = 'test';
  const { resetDatabase } = require('../scripts/db-reset');
  await resetDatabase({ log: () => {} });
};
