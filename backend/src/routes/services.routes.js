import { listIncidents, addIncidentNote, resolveIncident } from "../controllers/incidents.controller.js";
import { Router } from 'express';
import { serviceController } from '../controllers/services.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncRoute } from '../middleware/errors.js';

export function serviceRoutes(config, validateUrl) {
  const router = Router();
  const controller = serviceController(config, validateUrl);
  router.use(requireAuth(config.jwtSecret));
  router.get('/', asyncRoute(controller.list));
  router.post('/', asyncRoute(controller.create));
  router.get('/:id', asyncRoute(controller.get));
  router.patch('/:id', asyncRoute(controller.update));
  router.delete('/:id', asyncRoute(controller.remove));
  router.post('/:id/pause', asyncRoute(controller.pause));
  router.post('/:id/resume', asyncRoute(controller.resume));
  router.get('/:id/checks', asyncRoute(controller.checks));
  router.get('/:id/outages', asyncRoute(controller.outages));
  router.get("/:id/incidents", asyncRoute(listIncidents));
  router.post("/:id/incidents/:incidentId/notes", asyncRoute(addIncidentNote));
  router.post("/:id/incidents/:incidentId/resolve", asyncRoute(resolveIncident));
  return router;
}
