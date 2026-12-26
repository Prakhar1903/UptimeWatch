import { Service } from '../models/monitoring.js';
import { checkTarget } from './request-check.js';
import { saveCheck } from './save-check.js';

export const DEMO_INTERVAL_SECONDS = 10;

export function createChecker(config, {
  request = checkTarget,
  persist = saveCheck,
  now = () => new Date(),
  due = (time, inFlight) => Service.find({
    paused: false, nextCheckAt: { $lte: time }, _id: { $nin: inFlight },
  }).sort({ nextCheckAt: 1 }).limit(20).lean(),
  onError = () => console.error('An UptimeWatch check could not be saved.'),
} = {}) {
  const inFlight = new Set();
  let loading = false;

  async function run(service, timestamp) {
    const id = String(service._id);
    if (inFlight.has(id) || service.paused) return false;
    inFlight.add(id);
    try {
      const result = await request(service.url, { demoTargetUrl: config.demoTargetUrl });
      const seconds = config.demoMode ? DEMO_INTERVAL_SECONDS : service.intervalSeconds;
      const nextCheckAt = new Date(timestamp.getTime() + seconds * 1000);
      return await persist(service, { ...result, timestamp }, nextCheckAt);
    } finally {
      inFlight.delete(id);
    }
  }

  async function tick() {
    if (loading || inFlight.size >= 20) return;
    loading = true;
    try {
      const services = await due(now(), [...inFlight]);
      for (const service of services.slice(0, 20 - inFlight.size)) {
        void run(service, now()).catch(onError);
      }
    } finally {
      loading = false;
    }
  }

  function start() {
    const poll = () => { void tick().catch(onError); };
    const timer = setInterval(poll, 1000);
    poll();
    return () => clearInterval(timer);
  }

  return { run, tick, start };
}
