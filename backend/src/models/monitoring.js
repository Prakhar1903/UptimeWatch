import mongoose from 'mongoose';

const { Schema } = mongoose;
const serviceRef = { type: Schema.Types.ObjectId, ref: 'Service', required: true };
const checkSummaryFields = {
  timestamp: { type: Date, required: true },
  success: { type: Boolean, required: true },
  elapsedMs: { type: Number, required: true, min: 0 },
  httpStatus: Number,
  failureReason: String,
};

const serviceSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  url: { type: String, required: true },
  intervalSeconds: { type: Number, default: 30, min: 30, max: 60 },
  paused: { type: Boolean, default: false },
  health: { type: String, enum: ['pending', 'up', 'down'], default: 'pending' },
  consecutiveFailures: { type: Number, default: 0 },
  firstFailureAt: { type: Date, default: null },
  latestCheck: { type: new Schema(checkSummaryFields, { _id: false }), default: null },
  monitoringVersion: { type: Number, default: 0 },
  nextCheckAt: { type: Date, default: Date.now },
}, { timestamps: true });
serviceSchema.index({ owner: 1, createdAt: -1 });
serviceSchema.index({ paused: 1, nextCheckAt: 1 });

const checkSchema = new Schema({ service: serviceRef, ...checkSummaryFields });
checkSchema.index({ service: 1, timestamp: -1 });
checkSchema.index({ timestamp: 1 }, { expireAfterSeconds: 604800 });

const outageSchema = new Schema({
  service: serviceRef,
  startAt: { type: Date, required: true },
  endAt: { type: Date, default: null },
  durationMs: { type: Number, default: null },
  open: { type: Boolean, default: true },
  closureReason: { type: String, enum: ['recovered', 'target_changed'], default: null },
});
outageSchema.index({ service: 1, startAt: -1 });
outageSchema.index({ service: 1 }, { unique: true, partialFilterExpression: { open: true } });

export const Service = mongoose.model('Service', serviceSchema);
export const CheckResult = mongoose.model('CheckResult', checkSchema);
export const Outage = mongoose.model('Outage', outageSchema);

const incidentSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, required: true },
  service: serviceRef,
  outage: { type: Schema.Types.ObjectId, required: true, unique: true },
  serviceName: { type: String, required: true },
  firstFailureAt: { type: Date, required: true },
  confirmedAt: { type: Date, required: true },
  recoveredAt: Date,
  targetChangedAt: Date,
  resolvedAt: Date,
  rootCause: String,
  resolutionSummary: String,
  notes: [{ text: { type: String, required: true }, timestamp: { type: Date, required: true } }],
});
incidentSchema.index({ owner: 1, service: 1, resolvedAt: 1, confirmedAt: -1 });
export const Incident = mongoose.model('Incident', incidentSchema);
