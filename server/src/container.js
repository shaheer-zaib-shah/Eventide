// Builds the object graph once: repositories -> services -> controllers.
// Services receive their collaborators through the constructor, so tests can
// pass fakes instead (SDS 3.3).
const pool = require('./db/pool');
const config = require('./config/env');
const HealthRepository = require('./repositories/HealthRepository');
const SettingsRepository = require('./repositories/SettingsRepository');
const UserRepository = require('./repositories/UserRepository');
const VenueRepository = require('./repositories/VenueRepository');
const EventRepository = require('./repositories/EventRepository');
const RegistrationRepository = require('./repositories/RegistrationRepository');
const PaymentRepository = require('./repositories/PaymentRepository');
const JudgingRepository = require('./repositories/JudgingRepository');
const ChatRepository = require('./repositories/ChatRepository');
const NotificationRepository = require('./repositories/NotificationRepository');
const SponsorshipRepository = require('./repositories/SponsorshipRepository');
const AccommodationRepository = require('./repositories/AccommodationRepository');
const ReportRepository = require('./repositories/ReportRepository');
const DashboardRepository = require('./repositories/DashboardRepository');
const PasswordHasher = require('./services/PasswordHasher');
const TokenService = require('./services/TokenService');
const HealthService = require('./services/HealthService');
const SettingsService = require('./services/SettingsService');
const AuthService = require('./services/AuthService');
const UserService = require('./services/UserService');
const VenueService = require('./services/VenueService');
const VenueScheduler = require('./services/VenueScheduler');
const EventService = require('./services/EventService');
const RegistrationService = require('./services/RegistrationService');
const PaymentService = require('./services/PaymentService');
const ScoringService = require('./services/ScoringService');
const ChatService = require('./services/ChatService');
const NotificationService = require('./services/NotificationService');
const LiveService = require('./services/LiveService');
const SponsorshipService = require('./services/SponsorshipService');
const AccommodationService = require('./services/AccommodationService');
const ReportService = require('./services/ReportService');
const DashboardService = require('./services/DashboardService');
const { LiveUpdateHub } = require('./live/LiveUpdateHub');
const SystemController = require('./controllers/SystemController');
const AuthController = require('./controllers/AuthController');
const UserController = require('./controllers/UserController');
const VenueController = require('./controllers/VenueController');
const EventController = require('./controllers/EventController');
const RegistrationController = require('./controllers/RegistrationController');
const PaymentController = require('./controllers/PaymentController');
const JudgingController = require('./controllers/JudgingController');
const ChatController = require('./controllers/ChatController');
const LiveController = require('./controllers/LiveController');
const SponsorshipController = require('./controllers/SponsorshipController');
const AccommodationController = require('./controllers/AccommodationController');
const ReportController = require('./controllers/ReportController');
const DashboardController = require('./controllers/DashboardController');
const createFileStore = require('./storage/createFileStore');
const { authenticate, optionalAuthenticate } = require('./middleware/auth');

function buildContainer({ db = pool, fileStore = createFileStore(config.receiptStorage), liveHub = new LiveUpdateHub() } = {}) {
  const repositories = {
    healthRepository: new HealthRepository(db),
    settingsRepository: new SettingsRepository(db),
    userRepository: new UserRepository(db),
    venueRepository: new VenueRepository(db),
    eventRepository: new EventRepository(db),
    registrationRepository: new RegistrationRepository(db),
    paymentRepository: new PaymentRepository(db),
    judgingRepository: new JudgingRepository(db),
    chatRepository: new ChatRepository(db),
    notificationRepository: new NotificationRepository(db),
    sponsorshipRepository: new SponsorshipRepository(db),
    accommodationRepository: new AccommodationRepository(db),
    reportRepository: new ReportRepository(db),
    dashboardRepository: new DashboardRepository(db),
  };

  const helpers = {
    passwordHasher: new PasswordHasher({ cost: config.bcryptCost }),
    tokenService: new TokenService({ secret: config.jwtSecret, expiresIn: config.jwtExpiresIn }),
    fileStore,
    liveHub,
  };

  const notificationService = new NotificationService({ ...repositories, liveHub });
  const deps = { ...repositories, ...helpers, notificationService };
  const venueScheduler = new VenueScheduler(deps);
  const accommodationService = new AccommodationService(deps);
  const services = {
    healthService: new HealthService(deps),
    settingsService: new SettingsService(deps),
    authService: new AuthService(deps),
    userService: new UserService(deps),
    venueService: new VenueService(deps),
    venueScheduler,
    eventService: new EventService({ ...deps, venueScheduler }),
    registrationService: new RegistrationService(deps),
    paymentService: new PaymentService({ ...deps, accommodationService, maxReceiptBytes: config.receiptStorage.maxTotalBytes }),
    scoringService: new ScoringService(deps),
    chatService: new ChatService(deps),
    sponsorshipService: new SponsorshipService(deps),
    accommodationService,
    reportService: new ReportService(deps),
    dashboardService: new DashboardService(deps),
    notificationService,
  };
  services.liveService = new LiveService({ ...deps, authService: services.authService, chatService: services.chatService });

  const controllers = {
    systemController: new SystemController(services),
    authController: new AuthController(services),
    userController: new UserController(services),
    venueController: new VenueController(services),
    eventController: new EventController(services),
    registrationController: new RegistrationController(services),
    paymentController: new PaymentController(services),
    judgingController: new JudgingController(services),
    chatController: new ChatController(services),
    liveController: new LiveController(services),
    sponsorshipController: new SponsorshipController(services),
    accommodationController: new AccommodationController(services),
    reportController: new ReportController(services),
    dashboardController: new DashboardController(services),
  };

  const middleware = {
    authenticate: authenticate(services),
    optionalAuthenticate: optionalAuthenticate(services),
  };

  return { db, repositories, services, controllers, middleware, helpers };
}

module.exports = buildContainer;
