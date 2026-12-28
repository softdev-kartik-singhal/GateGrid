import { mailbox, redisConnection, startJobs } from './features/notifications/jobs.js';
import { attachLive } from './features/operations/live.js';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { pino } from 'pino';
import { createApp } from './app.js';
import { connectDatabase } from './config/database.js';
import { readEnv } from './config/env.js';

const logger = pino();
async function start() {
  const { MONGODB_URI, ...config } = readEnv();
  const app = createApp(config);
  await connectDatabase(MONGODB_URI);
  const stopJobs =
    config.NODE_ENV === 'development'
      ? await startJobs(
          mailbox(config.APP_ORIGIN),
          process.env.REDIS_URL ? redisConnection(process.env.REDIS_URL) : undefined,
        )
      : undefined;
  const host =
    config.NODE_ENV === 'production' && process.env.GATEGRID_CONTAINER === '1'
      ? '0.0.0.0'
      : '127.0.0.1';
  const server = app.listen(config.PORT, host);
  const live = attachLive(server, app, config.APP_ORIGIN);
  await once(server, 'listening');
  logger.info({ port: config.PORT, host }, 'GateGrid API listening');
  let draining = false;
  function shutdown() {
    if (draining) return;
    draining = true;
    const deadline = setTimeout(() => process.exit(1), 15000);
    deadline.unref();
    void live.close(async () => {
      try {
        await stopJobs?.();
        await mongoose.disconnect();
      } catch {
        process.exitCode = 1;
      }
    });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
start().catch(async () => {
  logger.error('Startup failed. Check environment, API port and writable replica set.');
  await mongoose.disconnect();
  process.exitCode = 1;
});
