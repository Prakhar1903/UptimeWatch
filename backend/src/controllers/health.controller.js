import { isDatabaseAvailable } from '../config/db.js';

export async function getHealth(req, res) {
  const dbReady = res.locals.databaseReady !== false && await isDatabaseAvailable();
  res.set('Cache-Control', 'no-store').status(dbReady ? 200 : 503).json({
    ok: dbReady,
    service: 'uptimewatch-backend',
    database: dbReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
}
