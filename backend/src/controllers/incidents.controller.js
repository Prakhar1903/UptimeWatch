import { z } from 'zod';
import { Incident } from '../models/monitoring.js';
import { HttpError } from '../middleware/errors.js';

const note = z.object({ text: z.string().trim().min(1).max(2000) }).strict();

function scope(req) {
  const ids = [req.params.id, req.params.incidentId].filter(Boolean);
  if (ids.some(id => !/^[a-f\d]{24}$/i.test(id))) throw new HttpError(404, 'Incident not found.');
  return { owner: req.userId, service: req.params.id };
}

export async function listIncidents(req, res) {
  const incidents = await Incident.find(scope(req)).sort({ resolvedAt: 1, confirmedAt: -1 }).limit(30);
  res.json({ incidents });
}

async function update(req, res, filter, mutation) {
  const identity = { ...scope(req), _id: req.params.incidentId };
  const incident = await Incident.findOneAndUpdate(
    { ...identity, resolvedAt: null, ...filter }, mutation, { new: true },
  );
  if (incident) return res.json({ incident });
  if (!await Incident.exists(identity)) throw new HttpError(404, 'Incident not found.');
  throw new HttpError(409, 'This action is unavailable for the current incident state.');
}

export function addIncidentNote(req, res) {
  return update(req, res, { 'notes.99': { $exists: false } }, {
    $push: { notes: { text: note.parse(req.body).text, timestamp: new Date() } },
  });
}

const resolution = z.object({
  rootCause: z.string().trim().min(1).max(2000).optional(),
  resolutionSummary: z.string().trim().min(1).max(2000).optional(),
}).strict();

export function resolveIncident(req, res) {
  const details = resolution.parse(req.body ?? {});
  return update(req, res, {
    $or: [{ recoveredAt: { $exists: true } }, { targetChangedAt: { $exists: true } }],
  }, { $set: { ...details, resolvedAt: new Date() } });
}
