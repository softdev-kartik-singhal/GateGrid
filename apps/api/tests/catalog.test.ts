import { expect, it } from 'vitest';
import { apiFixture, account } from './fixtures.js';
const { client, create, post } = apiFixture();
it('keeps booking secrets and ownership out of the public catalogue', async () => {
  const owner = await account('organiser');
  const guest = await account();
  const path = await create(owner.cookie);
  const events = await client.get('/api/v1/events?q=Gwalior').expect(200);
  expect(events.body.data.items).toHaveLength(1);
  const detail = await client.get('/api/v1' + path).expect(200);
  expect(detail.body.data).not.toHaveProperty('owner');
  expect(detail.body.data).not.toHaveProperty('key');
  await client.get('/api/v1/events/tickets').expect(401);
  const booked = await post(path + '/registrations', guest.cookie)
    .send({})
    .expect(201);
  const get = async (resource: string, cookie: string) =>
    (
      await client
        .get('/api/v1/events/' + resource)
        .set('Cookie', cookie)
        .expect(200)
    ).body.data;
  expect((await get('tickets', guest.cookie))[0].ticketId).toBe(booked.body.data.ticketId);
  expect(await get('tickets', owner.cookie)).toEqual([]);
  expect((await get('owned', guest.cookie)).items).toEqual([]);
  expect((await get('owned', owner.cookie)).items).toHaveLength(1);
});
