import express from 'express';
import healthRoutes from './routes/health.routes.js';
import { serviceRoutes } from './routes/services.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { handleError, HttpError } from './middleware/errors.js';

export function createApp(config, { isReady = () => true, validateUrl } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/health', (req, res, next) => {
    res.locals.databaseReady = isReady();
    next();
  }, healthRoutes);
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!isReady()) return next(new HttpError(503, 'Database is temporarily unavailable.'));
    next();
  });
  app.use('/api/auth', authRoutes(config));
  app.use('/api/services', serviceRoutes(config, validateUrl));
  app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use(handleError);
  return app;
}
