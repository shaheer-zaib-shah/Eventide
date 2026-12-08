// Loads server/.env (or server/.env.test when NODE_ENV=test) once and exposes
// typed settings. Every other module reads configuration from here.
const path = require('path');
const dotenv = require('dotenv');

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
  allowDbReset: process.env.ALLOW_DB_RESET === 'true',
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptCost: Number(process.env.BCRYPT_COST) || 10,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Time zone used to show times in messages and to cut the venue timeline into days.
  timeZone: process.env.TZ || 'Asia/Karachi',
});

module.exports = config;
