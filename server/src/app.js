const express = require('express');
const pool = require('./db/pool');

const app = express();
app.use(express.json({ limit: '100kb' }));

// Health check: proves the API can reach PostgreSQL.
app.get('/api/health', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT now() AS db_time,
              current_database() AS database,
              current_setting('server_version') AS server_version,
              EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'btree_gist') AS btree_gist_available`
    );
    res.json({ status: 'ok', db: rows[0] });
  } catch (err) {
    console.error('[health] database check failed:', err.message);
    res.status(503).json({
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is temporarily unavailable.' },
    });
  }
});

module.exports = app;
