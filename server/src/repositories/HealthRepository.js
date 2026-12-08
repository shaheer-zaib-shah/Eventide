const BaseRepository = require('./BaseRepository');

// Database checks for the health endpoint (no table of its own).
class HealthRepository extends BaseRepository {
  async ping() {
    const rows = await this.query(
      `SELECT now() AS db_time,
              current_setting('server_version') AS server_version,
              EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') AS btree_gist_installed`
    );
    return rows[0];
  }
}

module.exports = HealthRepository;
