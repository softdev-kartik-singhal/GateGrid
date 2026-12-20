import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { User, Session } from '../src/features/auth/models.js';
import { account, apiFixture, eventFields, observation } from './fixtures.js';

describe('identity and event authority', () => {
  const { client, post, create } = apiFixture();
  it('refuses public role escalation, checks passwords, sets HttpOnly and revokes on logout', async () => {
    const credentials = { email: 'campus@example.test', password: randomUUID() };
    await post('/auth/register', '')
      .send({ ...credentials, role: 'organiser' })
      .expect(400);
    const profile = await post('/auth/register', '').send(credentials).expect(201);
    expect(profile.body.data.role).toBe('attendee');
    expect(profile.body.data).not.toHaveProperty('passwordHash');
    const saved = await User.findOne({ email: credentials.email }).select('+passwordHash').orFail();
    expect(saved.passwordHash).not.toContain(credentials.password);
    await post('/auth/register', '')
      .send({ ...credentials, email: 'CAMPUS@example.test' })
      .expect(409);
    await post('/auth/login', '')
      .send({ ...credentials, password: randomUUID() })
      .expect(401);
    const result = await post('/auth/login', '').send(credentials).expect(200);
    const header = String(result.headers['set-cookie']?.[0]);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    const cookie = header.split(';')[0]!;
    const session = await Session.findOne({ user: saved._id });
    expect(session?.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(session?.digest).not.toBe(cookie.split('=')[1]);
    await post('/events', cookie).send(eventFields()).expect(403);
    await post('/auth/logout', cookie).send({}).expect(204);
    await post('/events', cookie).send(eventFields()).expect(401);
  });
  it('checks session expiry independently of TTL deletion', async () => {
    const owner = await account('organiser');
    await Session.updateOne({ user: owner.id }, { expiresAt: new Date(0) });
    await post('/events', owner.cookie).send(eventFields()).expect(401);
  });
  it('blocks cross-origin requests, missing headers, malformed bodies and unexpected fields', async () => {
    const url = '/api/v1/events';
    await client.post(url).send({}).expect(403);
    await post('/events', '').set('Origin', 'https://other.example').send({}).expect(403);
    await post('/events', '').send('text').expect(415);
    await post('/events', '').type('json').send('{').expect(400);
    await post('/events', '')
      .send({ name: 'x'.repeat(17000) })
      .expect(413);
    const owner = await account('organiser');
    await post('/events', owner.cookie)
      .send({ ...eventFields(), remaining: 999 })
      .expect(400);
    await post('/events', owner.cookie).send(eventFields(0)).expect(400);
    await post('/events', owner.cookie, 'invalid').send(eventFields()).expect(400);
    await post('/events', owner.cookie)
      .send({ ...eventFields(), closesAt: new Date(0).toISOString() })
      .expect(400);
  });
  it('scopes permission to the assigned event and restricts volunteer management and summaries', async () => {
    const owner = await account('organiser');
    const outsider = await account('organiser');
    const volunteer = await account();
    const path = await create(owner.cookie);
    const other = await create(outsider.cookie);
    const payload = observation(randomUUID());
    const grant = (cookie: string) =>
      client
        .put('/api/v1' + path + '/volunteers')
        .set({ Cookie: cookie, 'X-GateGrid': '1' })
        .send({ userId: volunteer.id });
    await grant(outsider.cookie).expect(403);
    await post(path + '/scans', outsider.cookie)
      .send(payload)
      .expect(403);
    await post(path + '/scans', volunteer.cookie)
      .send(payload)
      .expect(403);
    await grant(owner.cookie).expect(200);
    await grant(owner.cookie).expect(200);
    await post(path + '/scans', volunteer.cookie)
      .send(payload)
      .expect(200);
    await post(other + '/scans', volunteer.cookie)
      .send(payload)
      .expect(403);
    await client
      .get('/api/v1' + path + '/summary')
      .set('Cookie', volunteer.cookie)
      .expect(403);
  });
  it('limits excessive authentication attempts', async () => {
    const results = await Promise.all(
      Array.from({ length: 21 }, () => post('/auth/login', '').send({})),
    );
    expect(
      results.some(
        (response) => response.status === 429 && response.body.error.code === 'TOO_MANY_REQUESTS',
      ),
    ).toBe(true);
  });
});
