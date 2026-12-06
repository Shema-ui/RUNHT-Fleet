// Loads settings from the .env file at the repository root (or from the real environment).
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} environment variable is required. See .env.example.`);
  return value;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = required('JWT_SECRET');
if (nodeEnv === 'production' && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.');
}

module.exports = {
  nodeEnv,
  port: Number(process.env.PORT || 4000),
  jwtSecret,
  jwtTtl: process.env.JWT_TTL || '12h',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD || '',
    database: required('DB_NAME'),
  },
  weeklyRateRwf: Number(process.env.WEEKLY_RATE_RWF || 35000),
  tzOffsetHours: Number(process.env.TZ_OFFSET_HOURS || 2), // Rwanda is UTC+2 all year (no DST)
  businessName: process.env.BUSINESS_NAME || 'Motorcycle Fleet',
  corsOrigin: process.env.CORS_ORIGIN || '',
  obligationIntervalMin: Number(process.env.OBLIGATION_INTERVAL_MIN || 360),
};
