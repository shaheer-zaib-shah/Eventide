// Loads server/.env (or server/.env.test when NODE_ENV=test) once and exposes
// typed settings. Every other module reads configuration from here.
const path = require('path');
const dotenv = require('dotenv');
const { parseTrustProxy } = require('./trustProxy');

const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, '..', '..', envFile), quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Copy server/.env.example to server/${envFile} and fill it in.`);
  }
  return value;
}

const config = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  databaseUrl: required('DATABASE_URL'),
  databaseUrlUnpooled: process.env.DATABASE_URL_UNPOOLED || null,
  // Connections the server keeps open to Neon's pooler (NFR-01 load test: 30 halves latency at 50 users).
  dbPoolMax: Number(process.env.DB_POOL_MAX) || 30,
  allowDbReset: process.env.ALLOW_DB_RESET === 'true',
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptCost: Number(process.env.BCRYPT_COST) || 10,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Which proxies to trust for the visitor's address (see trustProxy.js). On Render behind Vercel: true.
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  // Time zone used to show times in messages and to cut the venue timeline into days.
  timeZone: process.env.TZ || 'Asia/Karachi',
  // Payment screenshots (Module 4). "s3": an S3-compatible bucket (Neon Object
  // Storage now, AWS S3 later: only these variables change). "local": a folder,
  // used by the automated tests and when no bucket is set up.
  receiptStorage: {
    driver: process.env.RECEIPT_STORAGE === 's3' ? 's3' : 'local',
    bucket: process.env.S3_BUCKET || null,
    region: process.env.AWS_REGION || null,
    // Set for Neon (and other S3-compatible services); left empty for AWS itself.
    endpoint: process.env.AWS_ENDPOINT_URL_S3 || null,
    localDir: process.env.RECEIPT_DIR || path.join(__dirname, '..', '..', 'uploads', 'receipts'),
    // FR-PAY-02 allows 2 MB a file; this caps all receipts together (free storage tiers).
    maxTotalBytes: (Number(process.env.RECEIPT_MAX_TOTAL_MB) || 100) * 1024 * 1024,
  },
});

module.exports = config;
