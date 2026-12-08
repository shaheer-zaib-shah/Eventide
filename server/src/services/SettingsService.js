const { NotFoundError, ValidationError } = require('../errors');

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

  // Admin sets the convention dates and seat-hold time (SRS 2.5, FR-REG-01).
  async updateConvention(changes) {
    if (changes.endsOn < changes.startsOn) {
      throw new ValidationError('The convention must end on or after its start date.', { field: 'endsOn' });
    }
    const settings = await this.#settings.update(changes);
    if (!settings) throw new NotFoundError('Convention settings have not been set up yet.');
    return settings;
  }
}

module.exports = SettingsService;
