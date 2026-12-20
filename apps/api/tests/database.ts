import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { afterAll, beforeAll } from 'vitest';
import { startReplica, unusedPort } from '../scripts/replica.js';
import { connectDatabase } from '../src/config/database.js';

export function testDatabase() {
  const name = 'gategrid_test_' + randomUUID().replaceAll('-', '');
  let dir: string | undefined;
  let stop: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    let base = 'mongodb://127.0.0.1:27018';
    if (process.env.GATEGRID_TEST_COMPOSE !== '1') {
      dir = await mkdtemp(join(tmpdir(), 'gategrid-'));
      const replica = await startReplica(dir, await unusedPort());
      base = replica.base;
      stop = replica.stop;
    }
    await connectDatabase(base + '/' + name + '?replicaSet=rs0&directConnection=true');
  }, 45000);
  afterAll(async () => {
    try {
      if (mongoose.connection.name === name && mongoose.connection.readyState === 1)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
      await stop?.();
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  }, 30000);
}
