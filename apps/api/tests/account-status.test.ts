import { randomUUID } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { account, apiFixture, observation } from './fixtures.js';
import { changeAdmin } from '../src/features/admin/service.js';
import { User } from '../src/features/auth/models.js';
import { startSession } from '../src/features/auth/service.js';
import { sessionName } from '../src/features/auth/routes.js';

const mail = vi.fn(async (_email: string, _url: string) => {});
const { client, post, create } = apiFixture(mail);
it('suspends once, blocks login, recovery and scanner requests, and requires fresh login after reactivation', async () => {
  const admin = await account();
  const operator = await User.findByIdAndUpdate(admin.id, { verified: true }).orFail();
  await changeAdmin(['grant', admin.id]);
  const cookie = sessionName + '=' + (await startSession(operator._id, 1));
  const owner = await account('organiser');
  const event = await create(owner.cookie);
  const email = 'staff@example.test';
  const credentials = { email, password: randomUUID() };
  const staff = (await post('/auth/register', '').send(credentials).expect(201)).body.data.userId;
  await User.updateOne({ _id: staff }, { verified: true });
  await post(event + '/team', owner.cookie)
    .send({ action: 'assign', gateId: 'main', email })
    .expect(200);
  const login = () => post('/auth/login', '').send(credentials);
  const original = String((await login().expect(200)).headers['set-cookie']?.[0]).split(';')[0]!;
  const lookup = (auth: string) =>
    post('/admin/accounts/lookup', auth).send({ email: email.toUpperCase() });
  await lookup('').expect(401);
  await lookup(owner.cookie).expect(403);
  const target = (await lookup(cookie).expect(200)).body.data;
  expect(target).toEqual({
    email,
    account: staff,
    verified: true,
    role: 'attendee',
    admin: false,
    suspended: false,
    gateHeld: false,
    version: 0,
  });
  await post(event + '/team', owner.cookie)
    .send({ action: 'policy', policy: 'exclusive' })
    .expect(200);
  await post(event + '/roster', original)
    .send({ gateId: 'main' })
    .expect(200);
  expect((await lookup(cookie)).body.data.gateHeld).toBe(true);
  const status = (body: object, auth = cookie) => post('/admin/accounts/status', auth).send(body);
  const request = { account: staff, version: 0, reason: 'security', action: 'suspend' };
  await status(request, owner.cookie).expect(403);
  await status({ ...request, account: admin.id }).expect(403);
  await status({ ...request, reason: 'invalid' }).expect(400);
  await post('/auth/forgot', '').send({ email }).expect(202);
  const token = mail.mock.calls[0]![1].split('#')[1];
  const results = await Promise.all([status(request), status(request)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  await post(event + '/scans', original)
    .send(observation(randomUUID()))
    .expect(401);
  await login().expect(401);
  await post('/auth/forgot', '').send({ email }).expect(202);
  expect(mail).toHaveBeenCalledTimes(1);
  await expect(changeAdmin(['grant', staff])).rejects.toThrow('ACCOUNT_UNAVAILABLE');
  const restore = { ...request, action: 'reactivate', reason: 'review' };
  await status(restore).expect(409);
  await status({ ...restore, version: 1 }).expect(200);
  await status(request).expect(409);
  await post('/auth/reset', '').send({ token, password: randomUUID() }).expect(400);
  await client.get('/api/v1/auth/me').set('Cookie', original).expect(401);
  await login().expect(200);
  const report = await client.get('/api/v1/admin/overview').set('Cookie', cookie).expect(200);
  expect(report.body.data.changes).toMatchObject([
    { action: 'reactivate', actorSuffix: admin.id.slice(-6), reason: 'review' },
    { action: 'suspend', accountSuffix: staff.slice(-6), reason: 'security' },
    { action: 'grant' },
  ]);
  expect(report.text).not.toContain(email);
});
