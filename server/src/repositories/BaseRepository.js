// Shared data-access code written once (SDS 3.2). Each subclass names its table
// and id column and adds its own queries. Rules never live here — only SQL, and
// only parameterized SQL ($1, $2, ...) so user input is never concatenated in.
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

class BaseRepository {
  #pool;
  #table;
  #idColumn;

  constructor(pool, { table = null, idColumn = null } = {}) {
    for (const name of [table, idColumn]) {
      if (name !== null && !IDENTIFIER.test(name)) {
        throw new Error(`Invalid SQL identifier "${name}"`);
      }
    }
    this.#pool = pool;
    this.#table = table;
    this.#idColumn = idColumn;
  }

  // Runs one parameterized query. Pass `client` to run it inside a transaction.
  async query(sql, params = [], client = null) {
    const runner = client || this.#pool;
    const result = await runner.query(sql, params);
    return result.rows;
  }

  // Subclasses override this to turn a row into a domain model.
  mapRow(row) {
    return row;
  }

  async findById(id, client = null) {
    this.#requireTable();
    const rows = await this.query(
      `SELECT * FROM "${this.#table}" WHERE "${this.#idColumn}" = $1`,
      [id],
      client
    );
    return rows.length ? this.mapRow(rows[0]) : null;
  }

  async findAll({ limit = 50, offset = 0 } = {}, client = null) {
    this.#requireTable();
    const rows = await this.query(
      `SELECT * FROM "${this.#table}" ORDER BY "${this.#idColumn}" LIMIT $1 OFFSET $2`,
      [limit, offset],
      client
    );
    return rows.map((row) => this.mapRow(row));
  }

  // Runs fn(client) inside BEGIN/COMMIT on one connection; any thrown error
  // rolls the whole transaction back (NFR-09) and is re-thrown to the caller.
  async withTransaction(fn) {
    const client = await this.#pool.connect();
    let releaseError;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        releaseError = rollbackErr; // broken connection: destroy it instead of reusing it
      }
      throw err;
    } finally {
      client.release(releaseError);
    }
  }

  #requireTable() {
    if (!this.#table || !this.#idColumn) {
      throw new Error(`${this.constructor.name} has no table configured`);
    }
  }
}

module.exports = BaseRepository;
