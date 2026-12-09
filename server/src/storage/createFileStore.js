// Picks the FileStore for this environment from config (server/.env).
const LocalFileStore = require('./LocalFileStore');
const S3FileStore = require('./S3FileStore');

function createFileStore({ driver, bucket, region, endpoint, localDir }) {
  return driver === 's3' ? new S3FileStore({ bucket, region, endpoint }) : new LocalFileStore({ dir: localDir });
}

module.exports = createFileStore;
