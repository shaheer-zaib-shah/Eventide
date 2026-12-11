// One shared node-postgres pool for the whole server (SRS 8.2: pg driver with a connection pool).
// DATABASE_URL is Neon's pooled (-pooler) endpoint; schema scripts use DATABASE_URL_UNPOOLED instead.
const { Pool } = require('pg');
const config = require('../config/env');

const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.dbPoolMax,
  idleTimeoutMillis: 30_000,
  // Neon may need a moment to wake a compute that scaled to zero.
  connectionTimeoutMillis: 10_000,
});

// An idle client losing its connection (e.g. compute suspended) must not crash the server.
pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

module.exports = pool;
