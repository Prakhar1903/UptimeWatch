import { fileURLToPath } from 'node:url';
import { parseTarget } from '../services/target.js';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const envPath = fileURLToPath(new URL('../../.env', import.meta.url));

export function loadEnv() {
  dotenv.config({ path: envPath, quiet: true });
  const portValue = process.env.PORT ?? '5000';
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) throw new Error('MONGODB_URI is required.');
  try {
    new mongoose.mongo.MongoClient(mongoUri);
  } catch {
    throw new Error('MONGODB_URI must be a valid MongoDB connection string.');
  }

  const jwtSecret = process.env.JWT_SECRET ?? '';
  if (Buffer.byteLength(jwtSecret) < 32 || jwtSecret.startsWith('replace-')) {
    throw new Error('JWT_SECRET must be a generated secret of at least 32 bytes.');
  }
  const expiry = /^([1-9]\d{0,6})([smhd])$/.exec(process.env.JWT_EXPIRES_IN ?? '1d');
  const secondsPerUnit = { s: 1, m: 60, h: 3600, d: 86400 };
  const jwtExpiresIn = expiry ? Number(expiry[1]) * secondsPerUnit[expiry[2]] : 0;
  if (jwtExpiresIn < 1 || jwtExpiresIn > 30 * 86400) {
    throw new Error('JWT_EXPIRES_IN must be between 1s and 30d.');
  }
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, production, or test.');
  }
  const demoModeValue = process.env.DEMO_MODE ?? 'false';
  const allowDemoValue = process.env.ALLOW_LOCAL_DEMO ?? 'false';
  if (![demoModeValue, allowDemoValue].every((value) => ['true', 'false'].includes(value))) {
    throw new Error('DEMO_MODE and ALLOW_LOCAL_DEMO must be true or false.');
  }
  let demoTargetUrl = null;
  if (nodeEnv === 'development' && allowDemoValue === 'true') {
    const value = process.env.DEMO_TARGET_URL;
    try {
      const url = parseTarget(value);
      if (!['127.0.0.1', '[::1]'].includes(url.hostname) || url.href !== value) throw new Error();
      demoTargetUrl = value;
    } catch {
      throw new Error('DEMO_TARGET_URL must be a canonical loopback HTTP or HTTPS URL.');
    }
  }
  return { port, mongoUri, jwtSecret, jwtExpiresIn, demoMode: demoModeValue === 'true', demoTargetUrl };
}
