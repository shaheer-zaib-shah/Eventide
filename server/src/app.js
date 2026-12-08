// Builds the Express app. Kept separate from server.js so tests can create the
// app with Supertest without opening a port.
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config/env');
const requestId = require('./middleware/requestId');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const systemRoutes = require('./routes/systemRoutes');

function createApp({ controllers }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', systemRoutes(controllers));

  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
