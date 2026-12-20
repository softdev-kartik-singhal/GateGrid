import { expect, it } from 'vitest';
import { Types } from 'mongoose';
import { apiFixture, account, observation } from './fixtures.js';
import { Station } from '../src/features/operations/report.js';
import { Scan } from '../src/features/scans/models.js';
const { post, client, create } = apiFixture();

it('scopes analytics, aggregates admissions once and exports escaped gate totals', async () => {
  const owner = await account('organiser'),
    guest = await account();
  const path = await create(owner.cookie);
  const get = (extension = '', cookie = owner.cookie) =>
    client.get('/api/v1' + path + '/analytics' + extension).set('Cookie', cookie);
  await get('', guest.cookie).expect(403);
  await get('.csv', guest.cookie).expect(403);
  const name = '=SUM(1,2) "East"';
  await post(path + '/team', owner.cookie)
    .send({ action: 'add', name })
    .expect(200);
  const { body } = await client
    .get('/api/v1' + path + '/team')
    .set('Cookie', owner.cookie)
    .expect(200);
  const gateId = body.data.gates[1].id;
  const ticket = (
    await post(path + '/registrations', guest.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  const attempt = { ...observation(ticket), gateId };
  for (const scan of [attempt, attempt, observation(ticket)])
    await post(path + '/scans', owner.cookie)
      .send(scan)
      .expect(200);
  const report = (await get().expect(200)).body.data;
  expect(report).toMatchObject({
    registered: 1,
    capacity: 3,
    confirmed: 1,
    duplicates: 1,
    observed: 2,
    reconciled: 0,
    conflicts: 0,
  });
  expect(report.gates[0]).toMatchObject({ confirmed: 0, duplicates: 1 });
  expect(report.gates[1]).toMatchObject({ confirmed: 1, duplicates: 0 });
  expect(report.timeline).toHaveLength(12);
  expect(report.timeline.reduce((sum: number, b: { count: number }) => sum + b.count, 0)).toBe(1);
  expect(report.recent).toHaveLength(2);
  expect(JSON.stringify(report)).not.toContain(ticket);
  const csv = await get('.csv').expect(200);
  expect(csv.headers['content-type']).toContain('text/csv');
  expect(csv.text).toContain('"Gate: =SUM(1,2) ""East""","1","1","0"');
  expect(csv.text).not.toContain(ticket);
  await Scan.updateMany({}, { $set: { receivedAt: new Date(Date.now() - 3700000) } });
  const older = (await get()).body.data;
  expect(older.confirmed).toBe(1);
  expect(older.timeline.every((b: { count: number }) => b.count === 0)).toBe(true);
});
it('never exposes stale or disconnected queue counts or connection identifiers', async () => {
  const owner = await account('organiser');
  const path = await create(owner.cookie);
  const event = path.split('/').pop()!;
  for (const [seconds, connection] of [
    [1, 'connected-test'],
    [2, null],
    [50, 'expired-test'],
  ] as const) {
    await Station.create({
      event,
      gateId: 'main',
      client: new Types.ObjectId(),
      lastSeen: new Date(Date.now() - seconds * 1000),
      pending: 5,
      connection,
    });
  }
  const report = (
    await client
      .get('/api/v1' + path + '/analytics')
      .set('Cookie', owner.cookie)
      .expect(200)
  ).body.data;
  expect(report.devices.map((d: { pending: number | null }) => d.pending)).toEqual([5, null, null]);
  expect(JSON.stringify(report)).not.toContain('connected-test');
});
