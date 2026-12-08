const { NotFoundError } = require('../errors');

const NOT_SET_UP = 'Platform settings have not been set up yet.';

class SettingsService {
  #settings;

  constructor({ settingsRepository }) {
    this.#settings = settingsRepository;
  }

  async getSettings() {
    const settings = await this.#settings.getCurrent();
    if (!settings) throw new NotFoundError(NOT_SET_UP);
    return settings;
  }

  // Admin changes the seat-hold time (FR-REG-01).
  async updateSettings(changes) {
    const settings = await this.#settings.update(changes);
    if (!settings) throw new NotFoundError(NOT_SET_UP);
    return settings;
  }
}

module.exports = SettingsService;
