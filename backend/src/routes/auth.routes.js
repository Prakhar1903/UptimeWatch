import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncRoute } from '../middleware/errors.js';

export function authRoutes(config) {
  const router = Router();
  const controller = authController(config);
  router.post('/signup', asyncRoute(controller.signup));
  router.post('/login', asyncRoute(controller.login));
  router.get('/me', requireAuth(config.jwtSecret), asyncRoute(controller.me));
  return router;
}
