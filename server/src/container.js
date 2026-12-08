// Builds the object graph once: repositories -> services -> controllers.
// Services receive their collaborators through the constructor, so tests can
// pass fakes instead (SDS 3.3).
const pool = require('./db/pool');
const config = require('./config/env');
const HealthRepository = require('./repositories/HealthRepository');
const SettingsRepository = require('./repositories/SettingsRepository');
const UserRepository = require('./repositories/UserRepository');
const PasswordHasher = require('./services/PasswordHasher');
const TokenService = require('./services/TokenService');
const HealthService = require('./services/HealthService');
const SettingsService = require('./services/SettingsService');
const AuthService = require('./services/AuthService');
const UserService = require('./services/UserService');
const SystemController = require('./controllers/SystemController');
const AuthController = require('./controllers/AuthController');
const UserController = require('./controllers/UserController');
const { authenticate } = require('./middleware/auth');

function buildContainer({ db = pool } = {}) {
  const repositories = {
    healthRepository: new HealthRepository(db),
    settingsRepository: new SettingsRepository(db),
    userRepository: new UserRepository(db),
  };

  const helpers = {
    passwordHasher: new PasswordHasher({ cost: config.bcryptCost }),
    tokenService: new TokenService({ secret: config.jwtSecret, expiresIn: config.jwtExpiresIn }),
  };

  const deps = { ...repositories, ...helpers };
  const services = {
    healthService: new HealthService(deps),
    settingsService: new SettingsService(deps),
    authService: new AuthService(deps),
    userService: new UserService(deps),
  };

  const controllers = {
    systemController: new SystemController(services),
    authController: new AuthController(services),
    userController: new UserController(services),
  };

  const middleware = {
    authenticate: authenticate(services),
  };

  return { db, repositories, services, controllers, middleware, helpers };
}

module.exports = buildContainer;
