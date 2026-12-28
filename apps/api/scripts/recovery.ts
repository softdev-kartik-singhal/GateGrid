import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/config/database.js';
import { seedSample } from './sample.js';
import { Ticket, Registration } from '../src/features/registrations/models.js';
import { Event } from '../src/features/events/models.js';
import request from 'supertest';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GATEGRID_TEST_COMPOSE !== '1')
  throw Error('Disposable CI replica required');
const db = 'gategrid_test_' + randomUUID().replaceAll('-', '');
const restored = db + '_restore';
const run = promisify(execFile);
const compose = async (...args: string[]) => {
  await run('docker', ['compose', ...args], { timeout: 90000 });
};
const tools = (...args: string[]) => compose('exec', '-T', 'mongo', ...args);
const archive = '--archive=/tmp/' + db + '.archive';
const app = createApp({ NODE_ENV: 'test', PORT: 4100, APP_ORIGIN: 'http://127.0.0.1:4100' });
const uri = (name: string) =>
  'mongodb://127.0.0.1:27018/' + name + '?replicaSet=rs0&directConnection=true';
try {
  await connectDatabase(uri(db));
  const id = await seedSample(randomUUID());
  const check = async () => {
    const event = await Event.findById(id).orFail();
    assert.equal(event.remaining, 1);
    assert.equal(await Registration.countDocuments({ event: id }), 2);
    assert.equal(await Ticket.countDocuments({ event: id, status: 'active' }), 2);
  };
  await check();
  await tools('mongodump', '--db', db, archive);
  await compose('stop', 'mongo');
  await request(app).get('/api/v1/health/live').expect(200);
  await request(app).get('/api/v1/health/ready').expect(503);
  await compose('up', '-d', '--wait', 'mongo');
  for (let i = 0; i < 10; i++) {
    if ((await request(app).get('/api/v1/health/ready')).status === 200) break;
    await delay(1000);
  }
  await request(app).get('/api/v1/health/ready').expect(200);
  await check();
  await mongoose.disconnect();
  await tools(
    'mongorestore',
    archive,
    '--nsFrom=' + db + '.*',
    '--nsTo=' + restored + '.*',
    '--stopOnError',
  );
  await connectDatabase(uri(restored));
  await check();
  console.log('Replica recovery and isolated restore checks passed.');
} finally {
  await mongoose.disconnect();
}
