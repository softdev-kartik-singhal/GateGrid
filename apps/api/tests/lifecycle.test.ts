import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { apiFixture, account, eventFields, observation } from './fixtures.js';
import { User } from '../src/features/auth/models.js';

let link = '';
const { post, client, create } = apiFixture(async (_email, url) => {
  link = url;
});
const token = () => link.split('#')[1];
it('protects drafts and requires verified private invitations even for direct reservations', async () => {
  const owner = await account('organiser'),
    guest = await account(),
    stranger = await account();
  const user = await User.findById(guest.id).orFail();
  const input = {
    ...eventFields(),
    state: 'draft',
    visibility: 'private',
    invitations: [user.email],
  };
  const creationKey = randomUUID();
  const result = await post('/events', owner.cookie, creationKey).send(input).expect(201);
  const path = '/events/' + result.body.data.eventId;
  const read = (cookie: string) => client.get('/api/v1' + path).set('Cookie', cookie);
  await read(guest.cookie).expect(404);
  await post(path + '/registrations', guest.cookie)
    .send({})
    .expect(404);
  const publish = { action: 'save', revision: 0, event: { ...input, state: 'published' } };
  await post(path + '/change', stranger.cookie)
    .send(publish)
    .expect(403);
  await post(path + '/change', owner.cookie)
    .send(publish)
    .expect(200);
  await post(path + '/change', owner.cookie)
    .send(publish)
    .expect(409);
  await read(guest.cookie).expect(404);
  await post('/events', owner.cookie, creationKey).send(input).expect(200);
  await post('/auth/verification', guest.cookie).send({}).expect(202);
  await post('/auth/verify', stranger.cookie).send({ token: token() }).expect(400);
  await post('/auth/verify', guest.cookie).send({ token: token() }).expect(204);
  await post('/auth/verify', guest.cookie).send({ token: token() }).expect(400);
  expect((await read(guest.cookie).expect(200)).body.data).not.toHaveProperty('invitations');
  await post(path + '/registrations', guest.cookie)
    .send({})
    .expect(201);
  await post(path + '/registrations', stranger.cookie)
    .send({})
    .expect(404);
  const listings = await client.get('/api/v1/events').expect(200);
  expect(JSON.stringify(listings.body)).not.toContain(result.body.data.eventId);
});
it('keeps booked seats through edits, cancels unused tickets and preserves check-ins', async () => {
  const owner = await account('organiser'),
    guest = await account();
  const path = await create(owner.cookie);
  const reserve = async (cookie: string) =>
    (
      await post(path + '/registrations', cookie)
        .send({})
        .expect(201)
    ).body.data.ticketId;
  const first = await reserve(owner.cookie),
    second = await reserve(guest.cookie);
  const read = async () => (await client.get('/api/v1' + path)).body.data;
  const { opensAt, closesAt } = await read();
  const save = (capacity: number) =>
    post(path + '/change', owner.cookie).send({
      action: 'save',
      revision: 0,
      event: { name: 'Changed', opensAt, closesAt, capacity },
    });
  await save(1).expect(409);
  await save(5).expect(200);
  expect(await read()).toMatchObject({ remaining: 3, capacity: 5 });
  const scan = async (id: string) =>
    (
      await post(path + '/scans', owner.cookie)
        .send(observation(id))
        .expect(200)
    ).body.data.decision;
  expect(await scan(first)).toBe('accepted');
  await post(path + '/change', owner.cookie)
    .send({ action: 'cancel', revision: 1 })
    .expect(200);
  expect(await scan(second)).toBe('cancelled');
  expect(await scan(first)).toBe('duplicate');
  await post(path + '/registrations', (await account()).cookie)
    .send({})
    .expect(409);
});
it('expires and consumes reset links once, revokes sessions and replaces passwords', async () => {
  const email = 'local@example.test',
    password = randomUUID();
  await post('/auth/register', '').send({ email, password }).expect(201);
  const login = (password: string) => post('/auth/login', '').send({ email, password });
  const session = await login(password).expect(200);
  const cookie = String(session.headers['set-cookie']?.[0]).split(';')[0]!;
  const forgot = () => post('/auth/forgot', '').send({ email }).expect(202);
  const unknown = await post('/auth/forgot', '')
    .send({ email: 'unknown@example.test' })
    .expect(202);
  expect((await forgot()).body).toEqual(unknown.body);
  await User.updateOne({ email }, { $set: { 'reset.expires': new Date(0) } });
  const replacement = randomUUID();
  const reset = () => post('/auth/reset', '').send({ token: token(), password: replacement });
  await reset().expect(400);
  await forgot();
  const results = await Promise.all([reset(), reset()]);
  expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
  await client.get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  await login(password).expect(401);
  await login(replacement).expect(200);
});

it('prevents publication of cancelled drafts and excludes simultaneous bookings after cancellation', async () => {
  const owner = await account('organiser');
  const draft = await post('/events', owner.cookie)
    .send({ ...eventFields(), state: 'draft' })
    .expect(201);
  const path = '/events/' + draft.body.data.eventId;
  await post(path + '/change', owner.cookie)
    .send({ action: 'cancel', revision: 0 })
    .expect(200);
  await client.get('/api/v1' + path).expect(404);
  const live = await create(owner.cookie);
  const guest = await account();
  const [cancel, book] = await Promise.all([
    post(live + '/change', owner.cookie).send({ action: 'cancel', revision: 0 }),
    post(live + '/registrations', guest.cookie).send({}),
  ]);
  expect(cancel.status).toBe(200);
  expect([201, 409]).toContain(book.status);
  const history = await client
    .get('/api/v1/events/tickets')
    .set('Cookie', guest.cookie)
    .expect(200);
  expect(history.body.data.map((entry: { status: string }) => entry.status)).toEqual(
    book.status === 201 ? ['cancelled'] : [],
  );
});
