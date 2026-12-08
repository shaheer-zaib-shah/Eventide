const { NotFoundError } = require('../errors');

class SettingsService {
  #settings;

  constructor({ settingsRepository }) {
    this.#settings = settingsRepository;
  }

  async getConvention() {
    const settings = await this.#settings.getCurrent();
    if (!settings) {
      throw new NotFoundError('Convention settings have not been set up yet.');
    }
    return settings;
  }
}

module.exports = SettingsService;
