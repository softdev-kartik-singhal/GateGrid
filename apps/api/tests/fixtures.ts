import type { Mailer } from '../src/features/auth/links.js';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import request from 'supertest';
import { beforeAll, afterAll } from 'vitest';
import { createApp } from '../src/app.js';
import { readHttpEnv } from '../src/config/env.js';
import { User } from '../src/features/auth/models.js';
import { hashPassword, startSession } from '../src/features/auth/service.js';
import { sessionName } from '../src/features/auth/routes.js';
import { testDatabase } from './database.js';

export function apiFixture(mail?: Mailer) {
  testDatabase();
  const server = createServer(createApp(readHttpEnv({ NODE_ENV: 'test' }), undefined, mail));
  beforeAll(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  });
  afterAll(async () => {
    if (server.listening) {
      server.close();
      await once(server, 'close');
    }
  });
  const client = request(server);
  function post(path: string, cookie: string, key: string = randomUUID()) {
    return client
      .post('/api/v1' + path)
      .set({ Cookie: cookie, 'X-GateGrid': '1', 'Idempotency-Key': key });
  }
  async function create(owner: string, capacity = 3) {
    const res = await post('/events', owner).send(eventFields(capacity)).expect(201);
    return '/events/' + String(res.body.data.eventId);
  }
  return { client, post, create, server };
}

export function eventFields(capacity = 3) {
  return {
    name: 'Gwalior Campus Tech Day (synthetic)',
    capacity,
    opensAt: new Date(Date.now() - 60000).toISOString(),
    closesAt: new Date(Date.now() + 3600000).toISOString(),
  };
}

export function observation(ticketId: string) {
  return { ticketId, scanId: randomUUID(), capturedAt: new Date().toISOString() };
}

// Pre-provision synthetic users and real sessions to isolate the capacity race
// from password hashing and authentication rate limits. No client bypasses auth.
export async function accounts(count: number, role: 'attendee' | 'organiser' = 'attendee') {
  const passwordHash = await hashPassword(randomUUID());
  const users = await User.insertMany(
    Array.from({ length: count }, () => ({
      email: randomUUID() + '@example.test',
      role,
      passwordHash,
    })),
  );
  return Promise.all(
    users.map(async (user) => ({
      id: user._id.toString(),
      cookie: sessionName + '=' + (await startSession(user._id)),
    })),
  );
}
export async function account(role: 'attendee' | 'organiser' = 'attendee') {
  const [user] = await accounts(1, role);
  if (!user) throw new Error('Missing fixture');
  return user;
}
