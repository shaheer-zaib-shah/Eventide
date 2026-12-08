// Rebuilds the database from scratch: drops the public schema, then runs every
// file in database/schema/ and database/seed/ in name order, in one transaction.
//
//   npm run db:reset            -> server/.env       (Neon branch "dev")
//   npm run db:reset:test       -> server/.env.test  (Neon branch "test")
//
// Uses the direct (non-pooled) connection, as Neon recommends for schema changes.
// Refuses to run unless ALLOW_DB_RESET=true is set in that env file, so it can
// never wipe a database by accident.
if (process.argv.includes('--test')) process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const config = require('../src/config/env');

const DATABASE_DIR = path.join(__dirname, '..', '..', 'database');

function sqlFilesIn(folder) {
  const dir = path.join(DATABASE_DIR, folder);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name: `${folder}/${name}`, sql: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

async function resetDatabase({ log = console.log } = {}) {
  if (!config.allowDbReset) {
    throw new Error('Refusing to reset: set ALLOW_DB_RESET=true in the env file of a dev or test database.');
  }
  if (!config.databaseUrlUnpooled) {
    throw new Error('DATABASE_URL_UNPOOLED is not set (schema changes need the direct connection).');
  }

  const files = [...sqlFilesIn('schema'), ...sqlFilesIn('seed')];
  const client = new Client({ connectionString: config.databaseUrlUnpooled });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    for (const file of files) {
      try {
        await client.query(file.sql);
      } catch (err) {
        err.message = `${file.name}: ${err.message}`;
        throw err;
      }
      log(`  applied ${file.name}`);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
  return files.map((f) => f.name);
}

module.exports = { resetDatabase };

if (require.main === module) {
  console.log(`Resetting the ${config.nodeEnv} database...`);
  resetDatabase()
    .then((applied) => console.log(`Done: ${applied.length} file(s) applied.`))
    .catch((err) => {
      console.error(`Database reset failed: ${err.message}`);
      process.exitCode = 1;
    });
}
