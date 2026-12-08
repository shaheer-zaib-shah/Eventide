// Builds the object graph once: repositories -> services -> controllers.
// Services receive their collaborators through the constructor, so tests can
// pass fakes instead (SDS 3.3).
const pool = require('./db/pool');
const HealthRepository = require('./repositories/HealthRepository');
const SettingsRepository = require('./repositories/SettingsRepository');
const HealthService = require('./services/HealthService');
const SettingsService = require('./services/SettingsService');
const SystemController = require('./controllers/SystemController');

function buildContainer({ db = pool } = {}) {
  const repositories = {
    healthRepository: new HealthRepository(db),
    settingsRepository: new SettingsRepository(db),
  };

  const services = {
    healthService: new HealthService(repositories),
    settingsService: new SettingsService(repositories),
  };

  const controllers = {
    systemController: new SystemController(services),
  };

  return { db, repositories, services, controllers };
}

module.exports = buildContainer;
