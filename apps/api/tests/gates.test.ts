import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { account, apiFixture, observation } from './fixtures.js';
import { User } from '../src/features/auth/models.js';
import { startSession } from '../src/features/auth/service.js';
import { sessionName } from '../src/features/auth/routes.js';
import { Scan } from '../src/features/scans/models.js';
const { post, client, create } = apiFixture();
it('restricts assignment, gate, scanner session, revocation and observation identity', async () => {
  const owner = await account('organiser'),
    volunteer = await account();
  const path = await create(owner.cookie);
  const url = '/api/v1' + path + '/team';
  const manage = (body: object) => post(path + '/team', owner.cookie).send(body);
  const team = async () =>
    (await client.get(url).set('Cookie', owner.cookie).expect(200)).body.data;
  const add = { action: 'add', name: 'East' };
  await post(path + '/team', volunteer.cookie)
    .send(add)
    .expect(403);
  await client.get(url).set('Cookie', volunteer.cookie).expect(403);
  await manage(add).expect(200);
  await manage({ ...add, name: 'east' }).expect(409);
  const gateId = (await team()).gates[1].id;
  const user = await User.findById(volunteer.id).orFail();
  const assign = { action: 'assign', gateId, email: user.email };
  await manage(assign).expect(400);
  await User.updateOne({ _id: user._id }, { verified: true });
  await manage(assign).expect(200);
  const listing = await client
    .get('/api/v1/events/scanner')
    .set('Cookie', volunteer.cookie)
    .expect(200);
  expect(listing.body.data[0].gates).toEqual([{ id: gateId, name: 'East' }]);
  const booking = await post(path + '/registrations', owner.cookie)
    .send({})
    .expect(201);
  const attempt = { ...observation(booking.body.data.ticketId), gateId };
  const scan = (cookie: string, body: object) => post(path + '/scans', cookie).send(body);
  await scan(volunteer.cookie, { ...attempt, gateId: 'main' }).expect(403);
  await scan(volunteer.cookie, observation(attempt.ticketId)).expect(403);
  const other = sessionName + '=' + (await startSession(user._id));
  const two = await Promise.all([scan(volunteer.cookie, attempt), scan(other, attempt)]);
  expect(two.map((r) => r.status).sort()).toEqual([200, 403]);
  expect(two.find((r) => r.status === 200)?.body.data.decision).toBe('accepted');
  expect(two.find((r) => r.status === 403)?.body.error.code).toBe('SCANNER_BOUND');
  expect((await Scan.findOne({ scanId: attempt.scanId }))?.gateId).toBe(gateId);
  const member = (await team()).members[0];
  await manage({ action: 'remove', membership: member.id }).expect(200);
  await scan(volunteer.cookie, attempt).expect(403);
  await manage({ ...assign, gateId: 'main' }).expect(200);
  await scan(volunteer.cookie, { ...attempt, gateId: 'main' }).expect(409);
  expect(await Scan.countDocuments({ scanId: attempt.scanId })).toBe(1);
});
it('keeps revocation scoped to the owner and serializes it with admission', async () => {
  const owner = await account('organiser'),
    guest = await account();
  const path = await create(owner.cookie);
  const ticket = async (cookie: string) =>
    (
      await post(path + '/registrations', cookie)
        .send({})
        .expect(201)
    ).body.data.ticketId;
  const first = await ticket(owner.cookie),
    second = await ticket(guest.cookie);
  const revoke = (ticketId: string, cookie = owner.cookie) =>
    post(path + '/team', cookie).send({ action: 'revoke', ticketId });
  const scan = (ticketId: string) =>
    post(path + '/scans', owner.cookie).send(observation(ticketId));
  await revoke(first, guest.cookie).expect(403);
  await revoke(randomUUID()).expect(409);
  await revoke(first).expect(200);
  expect((await scan(first)).body.data.decision).toBe('revoked');
  const [revoked, admitted] = await Promise.all([revoke(second), scan(second)]);
  expect([
    [200, 'revoked'],
    [409, 'accepted'],
  ]).toContainEqual([revoked.status, admitted.body.data.decision]);
});

it('serializes competing moves, preserves the binding on duplicate grants and audits only committed changes', async () => {
  const owner = await account('organiser'),
    staff = await account();
  const user = await User.findByIdAndUpdate(staff.id, { verified: true }).orFail();
  const path = await create(owner.cookie);
  const change = (input: object) => post(path + '/team', owner.cookie).send(input);
  const team = async () =>
    (
      await client
        .get('/api/v1' + path + '/team')
        .set('Cookie', owner.cookie)
        .expect(200)
    ).body.data;
  await change({ action: 'add', name: 'South' }).expect(200);
  const assign = { action: 'assign', email: user.email, gateId: 'main' };
  await change(assign).expect(200);
  const scan = (cookie: string, gateId: string) =>
    post(path + '/scans', cookie).send({ ...observation(randomUUID()), gateId });
  await scan(staff.cookie, 'main').expect(200);
  await change(assign).expect(409);
  const second = sessionName + '=' + (await startSession(user._id));
  await scan(second, 'main').expect(403);
  const before = await team();
  const membership = before.members[0].id,
    gateId = before.gates[1].id;
  const move = { action: 'reassign', membership, revision: 0, gateId };
  const race = await Promise.all([change(move), change(move)]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  await change({ action: 'remove', membership, revision: 0 }).expect(409);
  await scan(staff.cookie, 'main').expect(403);
  await scan(second, gateId).expect(200);
  await change({ action: 'remove', membership, revision: 1 }).expect(200);
  const after = await team();
  expect(after.members).toEqual([]);
  expect(after.history).toMatchObject([
    { action: 'remove', from: gateId, volunteer: staff.id },
    { action: 'reassign', from: 'main', to: gateId },
    { action: 'assign', to: 'main' },
  ]);
  expect(JSON.stringify(after.history)).not.toContain(user.email);
  await client
    .get('/api/v1' + path + '/team')
    .set('Cookie', staff.cookie)
    .expect(403);
});
