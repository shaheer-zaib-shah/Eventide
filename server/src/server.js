const config = require('./config/env');
const buildContainer = require('./container');
const createApp = require('./app');
const HoldExpiryJob = require('./services/HoldExpiryJob');

// Last-resort logging: an error that escapes every handler is logged, and the
// process manager (node --watch in development) restarts the server if it exits.
process.on('unhandledRejection', (reason) => {
  console.error('[process] unhandled rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[process] uncaught exception:', err);
  process.exit(1);
});

const container = buildContainer();
const app = createApp(container);

// FR-REG-06: expire unpaid seat holds every 5 minutes.
const holdExpiryJob = new HoldExpiryJob(container.services);
holdExpiryJob.start();

const server = app.listen(config.port, () => {
  console.log(`Eventide API (${config.nodeEnv}) listening on http://localhost:${config.port}`);
});

function shutdown(signal) {
  console.log(`${signal} received, closing server...`);
  holdExpiryJob.stop();
  container.helpers.liveHub.close(); // open live streams would keep server.close() waiting
  server.close(() => container.db.end().then(() => process.exit(0)));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
