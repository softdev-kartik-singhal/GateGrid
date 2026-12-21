import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { account, apiFixture, observation } from './fixtures.js';
import { changeAdmin, command } from '../src/features/admin/service.js';
import { User } from '../src/features/auth/models.js';
import { startSession } from '../src/features/auth/service.js';
import { sessionName } from '../src/features/auth/routes.js';

const { client, create, post } = apiFixture();
const path = '/api/v1/admin/overview';
it('protects platform data and audits only effective privilege changes', async () => {
  const owner = await account('organiser'),
    guest = await account();
  await client.get(path).expect(401);
  await client.get(path).set('Cookie', owner.cookie).expect(403);
  await client.get(path).set('Cookie', guest.cookie).expect(403);
  await post('/auth/register', '')
    .send({ email: 'test@example.test', password: randomUUID(), admin: true })
    .expect(400);
  expect(command.safeParse(['grant', 'invalid']).success).toBe(false);
  const grant = () => changeAdmin(['grant', guest.id]);
  await expect(grant()).rejects.toThrow('ACCOUNT_UNAVAILABLE');
  const user = await User.findByIdAndUpdate(guest.id, { verified: true }).orFail();
  const event = await create(owner.cookie);
  const ticket = (
    await post(event + '/registrations', guest.cookie)
      .send({})
      .expect(201)
  ).body.data.ticketId;
  await post(event + '/scans', owner.cookie)
    .send(observation(ticket))
    .expect(200);
  expect(await Promise.all([grant(), grant()]).then((values) => values.sort())).toEqual([
    false,
    true,
  ]);
  await client.get(path).set('Cookie', guest.cookie).expect(401);
  const fresh = async () =>
    sessionName +
    '=' +
    (await startSession(user._id, (await User.findById(user._id).orFail()).version));
  const cookie = await fresh();
  const res = await client.get(path).set('Cookie', cookie).expect(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body.data).toMatchObject({
    accounts: 2,
    admins: 1,
    openEvents: 1,
    registrations: 1,
    admissions: 1,
    unresolved: 0,
    changes: [{ source: 'cli', action: 'grant', accountSuffix: guest.id.slice(-6) }],
  });
  for (const value of [ticket, user.email, guest.id, owner.id])
    expect(res.text).not.toContain(value);
  await client
    .get('/api/v1' + event + '/team')
    .set('Cookie', cookie)
    .expect(403);
  expect(await changeAdmin(['revoke', guest.id])).toBe(true);
  await client.get(path).set('Cookie', cookie).expect(401);
  await client
    .get(path)
    .set('Cookie', await fresh())
    .expect(403);
});
