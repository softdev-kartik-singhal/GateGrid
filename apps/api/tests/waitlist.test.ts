import { Notice } from '../src/features/notifications/inbox.js';
import { expect, it } from 'vitest';
import { apiFixture, account, accounts } from './fixtures.js';
import { Event } from '../src/features/events/models.js';
import { Ticket, Waiting } from '../src/features/registrations/models.js';
const { client, post, create } = apiFixture();
it('serializes duplicate joins and concurrent capacity edits, promoting once in FIFO order', async () => {
  const owner = await account('organiser');
  const [a, b] = await accounts(2);
  const path = await create(owner.cookie, 1);
  const queue = (cookie: string) => post(path + '/waitlist', cookie).send({ action: 'join' });
  const status = async (cookie: string) =>
    (await client.get('/api/v1/events/waitlist').set('Cookie', cookie).expect(200)).body.data;
  await queue(a!.cookie).expect(409);
  await post(path + '/registrations', owner.cookie)
    .send({})
    .expect(201);
  await queue(owner.cookie).expect(409);
  const joins = await Promise.all([queue(a!.cookie).expect(200), queue(a!.cookie).expect(200)]);
  expect(joins[0].body.data).toEqual(joins[1].body.data);
  await queue(b!.cookie).expect(200);
  expect((await status(b!.cookie))[0].position).toBe(2);
  const e = await Event.findById(path.split('/').pop()).orFail();
  const edit = () =>
    post(path + '/change', owner.cookie).send({
      action: 'save',
      revision: 0,
      event: { name: e.name, opensAt: e.opensAt, closesAt: e.closesAt, capacity: 2 },
    });
  const results = await Promise.all([edit(), edit()]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await Notice.countDocuments({ event: e._id, attendee: a!.id })).toBe(1);
  expect(await status(a!.cookie)).toEqual([]);
  expect((await status(b!.cookie))[0].position).toBe(1);
  expect(await Ticket.countDocuments({ event: e._id })).toBe(2);
  expect((await Event.findById(e._id).orFail()).remaining).toBe(0);
  const leave = { action: 'leave', id: (await status(b!.cookie))[0].id };
  await post(path + '/waitlist', a!.cookie)
    .send(leave)
    .expect(204);
  expect(await Waiting.countDocuments({ event: e._id })).toBe(1);
  await post(path + '/waitlist', b!.cookie)
    .send(leave)
    .expect(204);
  await queue(b!.cookie).expect(200);
  await post(path + '/waitlist', b!.cookie)
    .send(leave)
    .expect(204);
  expect(await Waiting.countDocuments({ event: e._id })).toBe(1);
  await post(path + '/change', owner.cookie)
    .send({ action: 'cancel', revision: 1 })
    .expect(200);
  expect(await status(b!.cookie)).toEqual([]);
});
