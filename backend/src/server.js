import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from './app.js';
import { connectDB, hasDatabaseConnection, ReplicaSetRequired } from './config/db.js';
import { createChecker } from './services/checker.js';
import { loadEnv } from './config/env.js';

async function connectWithRetry(mongoUri) {
  while (true) {
    try {
      await connectDB(mongoUri);
      console.log('MongoDB and monitoring indexes are ready.');
      return;
    } catch (error) {
      if (error instanceof ReplicaSetRequired) {
        console.error('UptimeWatch requires a MongoDB replica set. See the README.');
      } else {
        console.error('MongoDB setup failed. Retrying in 5 seconds.');
      }
      await delay(5000);
    }
  }
}

function start() {
  const config = loadEnv();
  let initialized = false;
  const app = createApp(config, { isReady: () => initialized && hasDatabaseConnection() });
  const server = app.listen(config.port, async () => {
    console.log(`UptimeWatch backend listening on port ${config.port}`);
    await connectWithRetry(config.mongoUri);
    initialized = true;
    createChecker(config).start();
  });
  server.on('error', (error) => {
    console.error(`Could not start the HTTP server on port ${config.port} (${error.code}).`);
    process.exitCode = 1;
  });
}

try {
  start();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
