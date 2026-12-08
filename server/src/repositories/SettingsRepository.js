const BaseRepository = require('./BaseRepository');
const ConventionSettings = require('../models/ConventionSettings');

class SettingsRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'app_settings', idColumn: 'settings_id' });
  }

  mapRow(row) {
    return ConventionSettings.fromRow(row);
  }

  async getCurrent(client = null) {
    // DATE columns are returned as 'YYYY-MM-DD' text so time zones cannot shift them.
    const rows = await this.query(
      `SELECT convention_name,
              convention_starts_on::text AS convention_starts_on,
              convention_ends_on::text   AS convention_ends_on,
              seat_hold_hours
         FROM app_settings
        WHERE settings_id = 1`,
      [],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async update({ name, startsOn, endsOn, seatHoldHours }, client = null) {
    const rows = await this.query(
      `UPDATE app_settings
          SET convention_name = $1, convention_starts_on = $2, convention_ends_on = $3, seat_hold_hours = $4
        WHERE settings_id = 1
       RETURNING convention_name,
                 convention_starts_on::text AS convention_starts_on,
                 convention_ends_on::text   AS convention_ends_on,
                 seat_hold_hours`,
      [name, startsOn, endsOn, seatHoldHours],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }
}

module.exports = SettingsRepository;
