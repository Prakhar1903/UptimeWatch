import mongoose from 'mongoose';
import { CheckResult, Incident, Outage, Service } from '../models/monitoring.js';
import { transitionHealth } from './outage-state.js';

export async function saveCheck(snapshot, summary, nextCheckAt, checkId = new mongoose.Types.ObjectId()) {
  return mongoose.connection.transaction(async (session) => {
    if (await CheckResult.exists({ _id: checkId, service: snapshot._id }).session(session)) return true;

    // This write is the version fence. Concurrent service mutations conflict with it
    // and a transaction retry must match the version and pause state again.
    const current = await Service.findOneAndUpdate({
      _id: snapshot._id, monitoringVersion: snapshot.monitoringVersion, paused: false,
    }, { $set: { latestCheck: summary, nextCheckAt } }, { session });
    if (!current) return false;

    const { state, outageStart, closeOutage } = transitionHealth(current, summary);
    await Service.updateOne({ _id: current.id }, { $set: state }, { session });
    await CheckResult.create([{ _id: checkId, service: current.id, ...summary }], { session });

    if (outageStart) {
      const [outage] = await Outage.create([{ service: current.id, startAt: outageStart }], { session });
      await Incident.create([{
        owner: current.owner, service: current.id, outage: outage.id,
        serviceName: current.name, firstFailureAt: outageStart, confirmedAt: summary.timestamp,
      }], { session });
    }
    if (closeOutage) {
      const outage = await Outage.findOne({ service: current.id, open: true }).session(session);
      if (outage) {
        outage.set({
          open: false,
          endAt: summary.timestamp,
          durationMs: Math.max(0, summary.timestamp - outage.startAt),
          closureReason: 'recovered',
        });
        await outage.save({ session });
        await Incident.updateOne({ outage: outage.id }, { $set: { recoveredAt: summary.timestamp } }, { session });
      }
    }
    return true;
  }, { readPreference: 'primary', writeConcern: { w: 'majority' } });
}
