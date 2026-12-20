import { attachLive } from '../src/features/operations/live.js';
import { test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { readHttpEnv } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { seedSample, seedCalendar } from '../scripts/sample.js';
import { unusedPort } from '../scripts/replica.js';

export function browserFixture() {
  const db = 'gategrid_test_' + randomUUID().replaceAll('-', '');
  const password = randomUUID();
  const server = createServer();
  let live: ReturnType<typeof attachLive>;
  let base: string;
  let mail = '';

  test.beforeAll(async () => {
    const port = await unusedPort();
    base = 'http://127.0.0.1:' + port;
    await connectDatabase(
      'mongodb://127.0.0.1:27018/' + db + '?replicaSet=rs0&directConnection=true',
    );
    await seedSample(password);
    await seedCalendar();
    const app = createApp(
      readHttpEnv({ NODE_ENV: 'test', APP_ORIGIN: base }),
      undefined,
      async (_email, url) => {
        mail = url;
      },
    );
    server.on('request', app);
    live = attachLive(server, app, base);
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  });
  test.afterAll(async () => {
    await live?.close();
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  return {
    get base() {
      return base;
    },
    get mail() {
      return mail;
    },
    password,
  };
}
