// One shared node-postgres pool for the whole server (SDS 8.2: pg driver with a connection pool).
// DATABASE_URL is Neon's pooled (-pooler) endpoint; migrations use DATABASE_URL_UNPOOLED instead.
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  // Neon may need a moment to wake a compute that scaled to zero.
  connectionTimeoutMillis: 10_000,
});

// An idle client losing its connection (e.g. compute suspended) must not crash the server.
pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

module.exports = pool;
