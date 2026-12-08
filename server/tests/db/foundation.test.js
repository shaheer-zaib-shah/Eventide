// Database objects from 000_foundation.sql and the BaseRepository, on the Neon test branch.
const pool = require('../../src/db/pool');
const BaseRepository = require('../../src/repositories/BaseRepository');
const SettingsRepository = require('../../src/repositories/SettingsRepository');
const DbErrorMapper = require('../../src/errors/DbErrorMapper');
const { RuleViolationError } = require('../../src/errors');
const PlatformSettings = require('../../src/models/PlatformSettings');

const repo = new BaseRepository(pool, { table: 'app_settings', idColumn: 'settings_id' });

afterAll(() => pool.end());

// Runs SQL and returns the error it raised (or null).
async function errorFrom(sql, params = []) {
  try {
    await pool.query(sql, params);
    return null;
  } catch (err) {
    return err;
  }
}

describe('schema 000_foundation', () => {
  test('btree_gist extension is installed (needed for venue clash constraint)', async () => {
    const { rows } = await pool.query(`SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`);
    expect(rows).toHaveLength(1);
  });

  test('btree_gist supports an exclusion constraint on venue + time range', async () => {
    // Same shape as event_rounds_no_overlap (Module 2), on a temporary table.
    const result = await repo.withTransaction(async (client) => {
      await client.query(`CREATE TEMP TABLE clash_probe (
        venue_id INT, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ,
        EXCLUDE USING gist (venue_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
      ) ON COMMIT DROP`);
      await client.query(`INSERT INTO clash_probe VALUES (1, '2027-03-01 09:00+05', '2027-03-01 12:00+05')`);
      // back-to-back slot is allowed ('[)' range)
      await client.query(`INSERT INTO clash_probe VALUES (1, '2027-03-01 12:00+05', '2027-03-01 13:00+05')`);
      await client.query('SAVEPOINT s');
      let clash = null;
      try {
        await client.query(`INSERT INTO clash_probe VALUES (1, '2027-03-01 10:00+05', '2027-03-01 13:00+05')`);
      } catch (err) {
        clash = err;
      }
      await client.query('ROLLBACK TO SAVEPOINT s');
      return clash;
    });
    expect(result.code).toBe('23P01');
  });

  test('only one settings row can exist', async () => {
    const err = await errorFrom(
      `INSERT INTO app_settings (settings_id, seat_hold_hours) VALUES (2, 24)`
    );
    expect(err.code).toBe('23514');
    expect(err.constraint).toBe('app_settings_single_row');
  });

  test('seat-hold time outside 1–168 hours is rejected and mapped to a readable 422', async () => {
    const err = await errorFrom(`UPDATE app_settings SET seat_hold_hours = 200 WHERE settings_id = 1`);
    const mapped = DbErrorMapper.map(err);
    expect(mapped).toBeInstanceOf(RuleViolationError);
    expect(mapped.statusCode).toBe(422);
    expect(mapped.message).toBe('Seat-hold time must be between 1 and 168 hours.');
  });

  test('trg_touch_updated_at refreshes updated_at on update', async () => {
    const before = (await pool.query('SELECT updated_at FROM app_settings')).rows[0].updated_at;
    await pool.query('UPDATE app_settings SET seat_hold_hours = seat_hold_hours WHERE settings_id = 1');
    const after = (await pool.query('SELECT updated_at FROM app_settings')).rows[0].updated_at;
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });
});

describe('BaseRepository', () => {
  test('findById returns the row, or null when missing', async () => {
    expect((await repo.findById(1)).seat_hold_hours).toBe(48);
    expect(await repo.findById(999)).toBeNull();
  });

  test('findAll returns rows ordered by id', async () => {
    const rows = await repo.findAll();
    expect(rows.map((r) => r.settings_id)).toEqual([1]);
  });

  test('withTransaction commits when the function succeeds', async () => {
    await repo.withTransaction((client) =>
      client.query('UPDATE app_settings SET seat_hold_hours = 24 WHERE settings_id = 1')
    );
    expect((await repo.findById(1)).seat_hold_hours).toBe(24);
    await pool.query('UPDATE app_settings SET seat_hold_hours = 48 WHERE settings_id = 1');
  });

  test('withTransaction rolls everything back when the function throws (NFR-09)', async () => {
    await expect(
      repo.withTransaction(async (client) => {
        await client.query('UPDATE app_settings SET seat_hold_hours = 12 WHERE settings_id = 1');
        throw new Error('fail mid-operation');
      })
    ).rejects.toThrow('fail mid-operation');
    expect((await repo.findById(1)).seat_hold_hours).toBe(48);
  });

  test('parameters are never concatenated into SQL (injection text is just data)', async () => {
    const rows = await repo.query('SELECT $1::text AS value', ["1; DROP TABLE app_settings; --"]);
    expect(rows[0].value).toBe('1; DROP TABLE app_settings; --');
    expect(await repo.findById(1)).not.toBeNull();
  });

  test('rejects unsafe table names', () => {
    expect(() => new BaseRepository(pool, { table: 'users; DROP', idColumn: 'id' })).toThrow('Invalid SQL identifier');
  });
});

describe('SettingsRepository + PlatformSettings', () => {
  test('maps the row to a PlatformSettings model', async () => {
    const settings = await new SettingsRepository(pool).getCurrent();
    expect(settings).toBeInstanceOf(PlatformSettings);
    expect(settings.toPublicJSON()).toEqual({ seatHoldHours: 48 });
  });

  test('settings hold no event or convention dates (Eventide hosts many events)', async () => {
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'app_settings' ORDER BY ordinal_position`
    );
    expect(rows.map((r) => r.column_name)).toEqual(['settings_id', 'seat_hold_hours', 'updated_at']);
  });
});
