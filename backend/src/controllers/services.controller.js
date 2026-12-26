import mongoose from 'mongoose';
import { z } from 'zod';
import { CheckResult, Incident, Outage, Service } from '../models/monitoring.js';
import { HttpError } from '../middleware/errors.js';
import { DEMO_INTERVAL_SECONDS } from '../services/checker.js';
import { validateTarget } from '../services/target.js';

const serviceFields = z.object({
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().min(1).max(2048),
  intervalSeconds: z.number().int().min(30).max(60).optional(),
}).strict();
const patchFields = serviceFields.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Provide at least one change.',
});

function owned(req) {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw new HttpError(404, 'Service not found.');
  return { _id: req.params.id, owner: req.userId };
}

function requireService(service) {
  if (!service) throw new HttpError(404, 'Service not found.');
  return service;
}

export function serviceController(config, validate = validateTarget) {
  async function validateUrl(url) {
    try {
      await validate(url, { demoTargetUrl: config.demoTargetUrl });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, 'Could not resolve the target URL.');
    }
  }

  async function setPaused(req, res, paused) {
    const service = requireService(await Service.findOneAndUpdate(owned(req), {
      $set: { paused, ...(paused ? {} : { nextCheckAt: new Date() }) },
      $inc: { monitoringVersion: 1 },
    }, { new: true }));
    res.json({ service });
  }

  return {
    async list(req, res) {
      const services = await Service.find({ owner: req.userId }).sort({ createdAt: -1 });
      res.json({ services, demoIntervalSeconds: config.demoMode ? DEMO_INTERVAL_SECONDS : null });
    },
    async create(req, res) {
      const input = serviceFields.parse(req.body);
      await validateUrl(input.url);
      const service = await Service.create({ ...input, owner: req.userId });
      res.status(201).json({ service });
    },
    async get(req, res) {
      res.json({ service: requireService(await Service.findOne(owned(req))) });
    },
    async update(req, res) {
      const filter = owned(req);
      const input = patchFields.parse(req.body);
      requireService(await Service.findOne(filter).select('_id'));
      if (input.url !== undefined) await validateUrl(input.url);

      const service = await mongoose.connection.transaction(async (session) => {
        const current = requireService(await Service.findOne(filter).session(session));
        if (input.url !== undefined && input.url !== current.url) {
          const now = new Date();
          Object.assign(current, {
            health: 'pending', consecutiveFailures: 0, firstFailureAt: null,
            latestCheck: null, nextCheckAt: now, monitoringVersion: current.monitoringVersion + 1,
          });
          const outage = await Outage.findOne({ service: current.id, open: true }).session(session);
          if (outage) {
            outage.set({
              open: false, endAt: now, durationMs: Math.max(0, now - outage.startAt),
              closureReason: 'target_changed',
            });
            await outage.save({ session });
            await Incident.updateOne({ outage: outage.id }, { $set: { targetChangedAt: now } }, { session });
          }
        }
        current.set(input);
        return current.save({ session });
      });
      res.json({ service });
    },
    pause(req, res) { return setPaused(req, res, true); },
    resume(req, res) { return setPaused(req, res, false); },
    async remove(req, res) {
      const filter = owned(req);
      await mongoose.connection.transaction(async (session) => {
        const service = requireService(await Service.findOneAndDelete(filter, { session }));
        await CheckResult.deleteMany({ service: service.id }, { session });
        await Outage.deleteMany({ service: service.id }, { session });
        await Incident.deleteMany({ service: service.id }, { session });
      });
      res.sendStatus(204);
    },
    async checks(req, res) {
      const service = requireService(await Service.findOne(owned(req)).select('_id'));
      const checks = await CheckResult.find({ service: service.id }).sort({ timestamp: -1 }).limit(60);
      res.json({ checks });
    },
    async outages(req, res) {
      const service = requireService(await Service.findOne(owned(req)).select('_id'));
      const outages = await Outage.find({ service: service.id }).sort({ startAt: -1 }).limit(50);
      res.json({ outages });
    },
  };
}
