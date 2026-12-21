import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { account, apiFixture, observation } from './fixtures.js';
import { User } from '../src/features/auth/models.js';
import { Event } from '../src/features/events/models.js';
const { client, post, create } = apiFixture();
it('requires an open opt-in event and a permitted gate, omitting spent tickets and raw IDs', async () => {
  const owner = await account('organiser'),
    guest = await account();
  const path = await create(owner.cookie);
  const download = (cookie = owner.cookie, gateId = 'main') =>
    post(path + '/roster', cookie).send({ gateId });
  const policy = { action: 'policy', policy: 'provisional' };
  await download().expect(409);
  await post(path + '/team', guest.cookie)
    .send(policy)
    .expect(403);
  await post(path + '/team', owner.cookie)
    .send(policy)
    .expect(200);
  await download(guest.cookie).expect(403);
  await download(owner.cookie, 'a'.repeat(24)).expect(403);
  const user = await User.findByIdAndUpdate(guest.id, { verified: true }).orFail();
  await post(path + '/team', owner.cookie)
    .send({ action: 'assign', email: user.email, gateId: 'main' })
    .expect(200);
  const ticket = (
    await post(path + '/registrations', guest.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  const data = (await download(guest.cookie).expect(200)).body.data;
  expect(data.hashes).toEqual([
    createHash('sha256')
      .update(data.id + ':' + ticket)
      .digest('hex'),
  ]);
  expect(JSON.stringify(data)).not.toContain(ticket);
  expect(JSON.stringify(data)).not.toContain(user.email);
  expect(data.expires - data.issued).toBe(900000);
  await post(path + '/scans', owner.cookie)
    .send(observation(ticket))
    .expect(200);
  expect((await download().expect(200)).body.data.hashes).toEqual([]);
  await Event.updateOne({ _id: path.split('/').pop() }, { state: 'cancelled' });
  await download().expect(409);
});

it('routes passes, serializes checkout, and fences admission until a verified handoff', async () => {
  const owner = await account('organiser'),
    guest = await account();
  const path = await create(owner.cookie);
  const manage = (body: object) => post(path + '/team', owner.cookie).send(body);
  await manage({ action: 'add', name: 'North' }).expect(200);
  await manage({ action: 'policy', policy: 'exclusive' }).expect(200);
  await manage({ action: 'policy', policy: 'online_only' }).expect(409);
  await manage({ action: 'add', name: 'South' }).expect(409);
  const event = await Event.findById(path.split('/').pop()).orFail();
  const ticket = (
    await post(path + '/registrations', guest.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  const passes = await client.get('/api/v1/events/tickets').set('Cookie', guest.cookie).expect(200);
  const north = String(event.gates[0]!._id);
  const isMain = passes.body.data[0].entryGate === 'Main entrance';
  const gateId = isMain ? 'main' : north,
    wrong = isMain ? north : 'main';
  const scan = (gateId: string) =>
    post(path + '/scans', owner.cookie).send({ ...observation(ticket), gateId });
  await scan(wrong).expect(409);
  const checkout = (id = gateId) => post(path + '/roster', owner.cookie).send({ gateId: id });
  const activate = (rosterId: string, gate: string) =>
    post(path + '/roster/activate', owner.cookie).send({ rosterId, gateId: gate });
  const unused = (await checkout(wrong).expect(200)).body.data;
  expect((await activate(unused.id, wrong).expect(200)).body.data.hashes).toEqual([]);
  const abandoned = (await checkout().expect(200)).body.data;
  await Event.updateOne(
    { _id: event._id, 'checkouts.rosterId': abandoned.id },
    { $set: { 'checkouts.$.activateBy': new Date(0) } },
  );
  await activate(abandoned.id, gateId).expect(409);
  const race = await Promise.all([checkout(), checkout()]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  const roster = race.find((r) => r.status === 200)!.body.data;
  expect(roster.exclusive).toBe(true);
  expect(roster.hashes).toEqual([]);
  expect((await activate(roster.id, gateId).expect(200)).body.data.hashes).toHaveLength(1);
  await activate(roster.id, gateId).expect(409);
  await scan(gateId).expect(409);
  const release = (count: number, cookie = owner.cookie) =>
    post(path + '/roster/release', cookie).send({ rosterId: roster.id, count });
  await release(0, guest.cookie).expect(403);
  await release(1).expect(409);
  const attempt = { ...observation(ticket), gateId, rosterId: roster.id };
  const sync = () =>
    post(path + '/sync', owner.cookie)
      .send({ operator: owner.id, scans: [attempt] })
      .expect(200);
  expect((await sync()).body.data[0].decision).toBe('accepted');
  await release(0).expect(409);
  await release(1).expect(204);
  expect((await sync()).body.data[0].decision).toBe('accepted');
  const next = (await checkout().expect(200)).body.data;
  expect((await activate(next.id, gateId).expect(200)).body.data.hashes).toEqual([]);
  await release(1).expect(204);
  await scan(gateId).expect(409);
});
it('prevents switching existing bookings into a new partition layout', async () => {
  const owner = await account('organiser');
  const path = await create(owner.cookie);
  await post(path + '/registrations', owner.cookie)
    .send({})
    .expect(201);
  await post(path + '/team', owner.cookie)
    .send({ action: 'policy', policy: 'exclusive' })
    .expect(409);
});
