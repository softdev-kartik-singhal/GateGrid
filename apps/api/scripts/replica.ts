import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';

export async function unusedPort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  if (!address || typeof address === 'string') throw new Error('Missing TCP address');
  return address.port;
}

// Only initialise a mongod we launched ourselves. Never reconfigure an existing server.
export async function startReplica(path: string, port: number) {
  const host = '127.0.0.1:' + port;
  const base = 'mongodb://' + host;
  const child = spawn(
    'mongod',
    [
      '--dbpath',
      path,
      '--replSet',
      'rs0',
      '--port',
      String(port),
      '--bind_ip',
      '127.0.0.1',
      '--nounixsocket',
      '--logpath',
      join(path, 'mongod.log'),
      '--logappend',
    ],
    { stdio: 'ignore' },
  );
  const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
  let failed = false;
  child.once('error', () => {
    failed = true;
  });
  async function stop() {
    if (child.exitCode === null && !child.killed) child.kill('SIGTERM');
    await closed;
  }
  const client = new mongoose.mongo.MongoClient(base + '/?directConnection=true', {
    serverSelectionTimeoutMS: 10000,
  });
  try {
    await client.connect();
    const admin = client.db('admin');
    const status = await admin.command({ serverStatus: 1 });
    if (status.pid !== child.pid) throw new Error('Another process owns the MongoDB port');
    const initial = await admin.command({ hello: 1 });
    if (initial.isreplicaset && !initial.setName) {
      await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host }] } });
    }
    for (let i = 0; i < 60; i++) {
      if (failed || child.exitCode !== null) break;
      const hello = await admin.command({ hello: 1 });
      if (hello.isWritablePrimary && hello.setName === 'rs0') return { base, stop };
      await delay(150);
    }
    throw new Error(
      'Local replica failed to start. Check mongod on PATH, free port and ' +
        join(path, 'mongod.log'),
    );
  } catch (error) {
    await stop();
    throw error;
  } finally {
    await client.close();
  }
}
