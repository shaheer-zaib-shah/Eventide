// Builds the Express app. Kept separate from server.js so tests can create the
// app with Supertest without opening a port.
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config/env');
const requestId = require('./middleware/requestId');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const systemRoutes = require('./routes/systemRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const venueRoutes = require('./routes/venueRoutes');
const eventRoutes = require('./routes/eventRoutes');
const { registrationRoutes } = require('./routes/registrationRoutes');
const { paymentRoutes } = require('./routes/paymentRoutes');
const judgingRoutes = require('./routes/judgingRoutes');
const chatRoutes = require('./routes/chatRoutes');
const liveRoutes = require('./routes/liveRoutes');
const sponsorshipRoutes = require('./routes/sponsorshipRoutes');
const accommodationRoutes = require('./routes/accommodationRoutes');
const reportRoutes = require('./routes/reportRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');

function createApp({ controllers, middleware }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  // Behind a proxy (Vite in development; Vercel and Render when deployed) req.ip should be the real client.
  app.set('trust proxy', config.trustProxy);

  app.use('/api', systemRoutes(controllers, middleware));
  app.use('/api/auth', authRoutes(controllers));
  app.use('/api/users', userRoutes(controllers, middleware));
  app.use('/api/venues', venueRoutes(controllers, middleware));
  app.use('/api', judgingRoutes(controllers, middleware)); // full paths: /judges, /rounds/..., /events/:id/judging
  app.use('/api', chatRoutes(controllers, middleware)); // full paths: /chats, /events/:id/chat, /chat/:messageId
  app.use('/api', liveRoutes(controllers, middleware)); // full paths: /live, /live/token, /notifications
  app.use('/api', sponsorshipRoutes(controllers, middleware)); // full paths: /sponsorship-packages, /sponsorships, /deliverables
  app.use('/api', accommodationRoutes(controllers, middleware)); // full paths: /accommodation, /rooms, /hostel
  app.use('/api/reports', reportRoutes(controllers, middleware));
  app.use('/api/dashboard', dashboardRoutes(controllers, middleware));
  app.use('/api/events', eventRoutes(controllers, middleware));
  app.use('/api/registrations', registrationRoutes(controllers, middleware));
  app.use('/api/payments', paymentRoutes(controllers, middleware));

  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
