import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { account, apiFixture, observation } from './fixtures.js';
import { Scan, Conflict } from '../src/features/scans/models.js';
import { sessionName } from '../src/features/auth/routes.js';
import { startSession } from '../src/features/auth/service.js';
import { Types } from 'mongoose';
const { client, create, post } = apiFixture();
it('reconciles in commit order and replays a lost acknowledgement without counting twice', async () => {
  const owner = await account('organiser'),
    other = await account();
  const path = await create(owner.cookie);
  const first = owner.cookie,
    second = sessionName + '=' + (await startSession(new Types.ObjectId(owner.id)));
  const ticket = async (cookie: string) =>
    (
      await post(path + '/registrations', cookie)
        .send({})
        .expect(201)
    ).body.data.ticketId;
  const one = await ticket(first),
    two = await ticket(other.cookie);
  const team = (body: object) =>
    post(path + '/team', first)
      .send(body)
      .expect(200);
  await team({ action: 'policy', policy: 'provisional' });
  const roster = async (cookie: string) =>
    (
      await post(path + '/roster', cookie)
        .send({ gateId: 'main' })
        .expect(200)
    ).body.data.id;
  const a = { ...observation(one), rosterId: await roster(first) };
  a.capturedAt = new Date().toISOString();
  const id = await roster(second);
  const b = { ...observation(one), rosterId: id };
  const revoked = { ...observation(two), rosterId: id };
  await team({ action: 'revoke', ticketId: two });
  const send = (cookie: string, scans: object[]) =>
    post(path + '/sync', cookie).send({ operator: owner.id, scans });
  await send(other.cookie, [a]).expect(403);
  await send(first, [a, a]).expect(400);
  const won = (await send(second, [b, revoked]).expect(200)).body.data;
  expect(won).toEqual([
    { scanId: b.scanId, canonical: b.scanId, decision: 'accepted' },
    { scanId: revoked.scanId, canonical: null, decision: 'revoked' },
  ]);
  expect((await send(second, [b, revoked]).expect(200)).body.data).toEqual(won);
  const changed = { ...b, rosterId: randomUUID() };
  const lost = await send(first, [changed, a]).expect(200);
  expect(lost.body.data).toEqual([
    { scanId: b.scanId, error: 'SCAN_ID_REUSED' },
    { scanId: a.scanId, decision: 'duplicate', canonical: b.scanId },
  ]);
  const get = (cookie: string) => client.get('/api/v1' + path + '/conflicts').set('Cookie', cookie);
  await get(other.cookie).expect(403);
  const result = (await get(first).expect(200)).body.data;
  expect(result).toMatchObject({ observed: 3, confirmed: 1, total: 2, open: 2 });
  expect(JSON.stringify(result)).not.toContain(one);
  const mark = (cookie: string) =>
    post(path + '/conflicts/review', cookie).send({ scanId: a.scanId });
  await mark(other.cookie).expect(403);
  const ack = (await mark(first).expect(200)).body.data;
  expect((await mark(first).expect(200)).body.data).toEqual(ack);
  expect((await get(first)).body.data.open).toBe(1);
  expect(await Scan.countDocuments()).toBe(3);
  expect(await Conflict.countDocuments()).toBe(2);
});
it('preserves unverified and policy-changed observations without granting admission', async () => {
  const owner = await account('organiser');
  const path = await create(owner.cookie);
  const policy = (policy: string) =>
    post(path + '/team', owner.cookie)
      .send({ action: 'policy', policy })
      .expect(200);
  await policy('provisional');
  const ticket = (
    await post(path + '/registrations', owner.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  const rosterId = (
    await post(path + '/roster', owner.cookie)
      .send({ gateId: 'main' })
      .expect(200)
  ).body.data.id;
  const attempt = { ...observation(ticket), rosterId };
  await policy('online_only');
  const response = await post(path + '/sync', owner.cookie)
    .send({
      operator: owner.id,
      scans: [attempt, { ...observation(ticket), rosterId: randomUUID() }],
    })
    .expect(200);
  expect(response.body.data.map((s: { decision: string }) => s.decision)).toEqual([
    'policy_changed',
    'unverified',
  ]);
  expect(
    (await post(path + '/scans', owner.cookie).send(observation(ticket))).body.data.decision,
  ).toBe('accepted');
});

it('checks volunteer access again on upload and when replaying a committed batch', async () => {
  const { User } = await import('../src/features/auth/models.js');
  const { Membership } = await import('../src/features/events/models.js');
  const owner = await account('organiser'),
    staff = await account();
  const path = await create(owner.cookie);
  const team = (body: object) =>
    post(path + '/team', owner.cookie)
      .send(body)
      .expect(200);
  await team({ action: 'policy', policy: 'provisional' });
  const person = await User.findByIdAndUpdate(staff.id, { verified: true }).orFail();
  const assign = { action: 'assign', email: person.email, gateId: 'main' };
  await team(assign);
  const ticket = (
    await post(path + '/registrations', owner.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  const rosterId = (
    await post(path + '/roster', staff.cookie)
      .send({ gateId: 'main' })
      .expect(200)
  ).body.data.id;
  const item = { ...observation(ticket), rosterId };
  const upload = () =>
    post(path + '/sync', staff.cookie)
      .send({ operator: staff.id, scans: [item] })
      .expect(200);
  const remove = async () => {
    const membership = await Membership.findOne({ user: staff.id }).orFail();
    await team({ action: 'remove', membership: String(membership._id) });
  };
  await remove();
  expect((await upload()).body.data[0].error).toBe('SCANNER_NOT_ASSIGNED');
  expect(await Scan.countDocuments({ scanId: item.scanId })).toBe(0);
  await team(assign);
  const replies = await Promise.all([upload(), upload()]);
  for (const result of replies) expect(result.body.data[0].decision).toBe('accepted');
  await remove();
  expect((await upload()).body.data[0].error).toBe('SCANNER_NOT_ASSIGNED');
  expect(await Scan.countDocuments({ scanId: item.scanId })).toBe(1);
});
