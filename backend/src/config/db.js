import mongoose from 'mongoose';
import { CheckResult, Incident, Outage, Service } from '../models/monitoring.js';
import { User } from '../models/user.js';

export class ReplicaSetRequired extends Error {}

export async function connectDB(uri, { dbName } = {}) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000, autoIndex: false, bufferCommands: false, ...(dbName ? { dbName } : {}) });
  const hello = await mongoose.connection.db.command({ hello: 1 });
  if (!hello.setName) throw new ReplicaSetRequired();
  // MongoDB acknowledges each index creation before APIs or the checker can write.
  await Promise.all([User, Service, CheckResult, Outage, Incident].map((model) => model.createIndexes()));
}

export function hasDatabaseConnection() {
  return mongoose.connection.readyState === 1;
}

export async function isDatabaseAvailable() {
  if (!hasDatabaseConnection()) return false;
  try {
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 1500 });
    return true;
  } catch {
    return false;
  }
}
