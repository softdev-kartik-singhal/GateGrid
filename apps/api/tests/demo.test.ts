import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { Event } from '../src/features/events/models.js';
import { Registration, Ticket } from '../src/features/registrations/models.js';
import { Scan } from '../src/features/scans/models.js';
import { account, accounts, apiFixture, observation } from './fixtures.js';

describe('GateGrid online demonstration', () => {
  const { client, post, create } = apiFixture();
  it('reserves the final seat once, records two scans, and replays the winner safely', async () => {
    const owner = await account('organiser');
    const volunteer = await account();
    const path = await create(owner.cookie, 3);
    const event = path.split('/').at(-1)!;
    await client
      .put('/api/v1' + path + '/volunteers')
      .set({ Cookie: owner.cookie, 'X-GateGrid': '1' })
      .send({ userId: volunteer.id })
      .expect(200);

    const issued: string[] = [];
    for (let i = 0; i < 2; i++) {
      const credentials = { email: randomUUID() + '@example.test', password: randomUUID() };
      await post('/auth/register', '').send(credentials).expect(201);
      const auth = await post('/auth/login', '').send(credentials).expect(200);
      const cookie = String(auth.headers['set-cookie']?.[0]).split(';')[0]!;
      const result = await post(path + '/registrations', cookie)
        .send({})
        .expect(201);
      issued.push(z.uuidv4().parse(result.body.data.ticketId));
    }
    const validBefore = await Ticket.countDocuments({
      event,
      ticketId: { $in: issued },
      status: 'active',
      validFrom: { $lte: new Date() },
      validUntil: { $gt: new Date() },
    });
    expect(validBefore).toBe(2);
    expect((await Event.findById(event))?.remaining).toBe(1);

    const contenders = await accounts(50);
    const attempts = contenders.map((user) => ({ ...user, key: randomUUID() }));
    const responses = await Promise.all(
      attempts.map(({ cookie, key }) => post(path + '/registrations', cookie, key).send({})),
    );
    const wins = responses.filter((r) => r.status === 201);
    const soldOut = responses.filter((r) => r.status === 409 && r.body.error.code === 'SOLD_OUT');
    expect(wins).toHaveLength(1);
    expect(soldOut).toHaveLength(49);
    const winner = attempts[responses.indexOf(wins[0]!)]!;
    const replay = await post(path + '/registrations', winner.cookie, winner.key)
      .send({})
      .expect(200);
    expect(replay.body).toEqual(wins[0]!.body);
    const counts = {
      registrations: await Registration.countDocuments({ event }),
      tickets: await Ticket.countDocuments({ event }),
      remaining: (await Event.findById(event))?.remaining,
    };
    expect(counts).toEqual({ registrations: 3, tickets: 3, remaining: 0 });

    const clients = [owner, volunteer].map((user) => ({
      cookie: user.cookie,
      body: observation(issued[0]!),
    }));
    const results = await Promise.all(
      clients.map((c) =>
        post(path + '/scans', c.cookie)
          .send(c.body)
          .expect(200),
      ),
    );
    const decisions = results.map((r) => r.body.data.decision as string);
    expect([...decisions].sort()).toEqual(['accepted', 'duplicate']);
    const successful = decisions.indexOf('accepted');
    const accepted = clients[successful]!;
    for (const result of results) expect(result.body.data.canonical).toBe(accepted.body.scanId);
    const summary = async () =>
      (
        await client
          .get('/api/v1' + path + '/summary')
          .set('Cookie', owner.cookie)
          .expect(200)
      ).body.data;
    const before = await summary();
    expect(before.confirmed).toBe(1);
    const retry = await post(path + '/scans', accepted.cookie)
      .send(accepted.body)
      .expect(200);
    expect(retry.body).toEqual(results[successful]!.body);
    const after = await summary();
    expect(after).toEqual(before);
    const persisted = {
      observations: await Scan.countDocuments({ event }),
      canonical: await Scan.countDocuments({ event, decision: 'accepted' }),
      duplicates: await Scan.countDocuments({ event, decision: 'duplicate' }),
      checkedIn: await Ticket.countDocuments({
        event,
        status: 'checked_in',
        acceptedScanId: accepted.body.scanId,
      }),
    };
    expect(persisted).toEqual({ observations: 2, canonical: 1, duplicates: 1, checkedIn: 1 });
    const evidence = {
      scenario: 'Synthetic Gwalior campus event, online only',
      capacity: after.capacity,
      validBefore,
      concurrentRequests: responses.length,
      created: wins.length,
      soldOut: soldOut.length,
      ...counts,
      decisions,
      ...persisted,
      confirmedBeforeReplay: before.confirmed,
      confirmedAfterReplay: after.confirmed,
      identicalDecision:
        retry.body.data.scanId === accepted.body.scanId && retry.body.data.decision === 'accepted',
    };
    console.log(JSON.stringify(evidence, null, 2));
    if (process.env.GATEGRID_SAVE_DEMO === '1') {
      await mkdir('.local', { recursive: true });
      await writeFile(
        '.local/demo.json',
        JSON.stringify(
          {
            ...evidence,
            registrationResponses: responses.map((r) => ({
              status: r.status,
              code: r.body.error?.code ?? 'CREATED',
            })),
            scanResponses: results.map((r) => ({
              status: r.status,
              decision: r.body.data.decision,
            })),
            retry: { status: retry.status, decision: retry.body.data.decision },
          },
          null,
          2,
        ) + '\n',
      );
    }
  }, 30000);
});
