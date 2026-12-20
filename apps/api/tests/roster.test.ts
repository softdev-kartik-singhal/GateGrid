import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { account, apiFixture, observation } from './fixtures.js';
import { User } from '../src/features/auth/models.js';
import { Event } from '../src/features/events/models.js';
const { post, create } = apiFixture();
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
