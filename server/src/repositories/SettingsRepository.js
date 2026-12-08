const BaseRepository = require('./BaseRepository');
const PlatformSettings = require('../models/PlatformSettings');

class SettingsRepository extends BaseRepository {
  constructor(pool) {
    super(pool, { table: 'app_settings', idColumn: 'settings_id' });
  }

  mapRow(row) {
    return PlatformSettings.fromRow(row);
  }

  async getCurrent(client = null) {
    const rows = await this.query('SELECT seat_hold_hours FROM app_settings WHERE settings_id = 1', [], client);
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async update({ seatHoldHours }, client = null) {
    const rows = await this.query(
      'UPDATE app_settings SET seat_hold_hours = $1 WHERE settings_id = 1 RETURNING seat_hold_hours',
      [seatHoldHours],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }
}

module.exports = SettingsRepository;
