const { ServiceUnavailableError } = require('../errors');

class HealthService {
  #health;

  constructor({ healthRepository }) {
    this.#health = healthRepository;
  }

  async check() {
    try {
      const db = await this.#health.ping();
      return { status: 'ok', db };
    } catch (err) {
      console.error('[health] database check failed:', err.message);
      throw new ServiceUnavailableError('Database is temporarily unavailable.');
    }
  }
}

module.exports = HealthService;
