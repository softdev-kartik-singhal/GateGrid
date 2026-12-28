import { register } from '../src/features/registrations/service.js';
import { pace } from '../src/features/registrations/pacing.js';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { it, describe, expect } from 'vitest';
import { Event } from '../src/features/events/models.js';
import { Registration, Ticket } from '../src/features/registrations/models.js';
import { Scan } from '../src/features/scans/models.js';
import { account, apiFixture, eventFields, observation } from './fixtures.js';

// Force the database to reject a downstream insert in this disposable test database.
// The API's real transaction must roll back every earlier write.
async function rejectInserts(collection: string, work: () => Promise<void>) {
  const db = mongoose.connection.db!;
  if (!db.databaseName.startsWith('gategrid_test_'))
    throw new Error('Expected an isolated test database');
  await db.command({ collMod: collection, validator: { blockedByTest: { $exists: true } } });
  try {
    await work();
  } finally {
    await db.command({ collMod: collection, validator: {} });
  }
}

describe('durable invariants', () => {
  const { post, create } = apiFixture();
  it('preserves final-seat correctness across independent writers without HTTP pacing', async () => {
    const owner = await account('organiser'),
      visitor = await account();
    const event = new mongoose.Types.ObjectId((await create(owner.cookie, 1)).split('/').pop()!);
    const results = await Promise.allSettled(
      [owner, visitor].map((user) =>
        register(event, new mongoose.Types.ObjectId(user.id), randomUUID()),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason.code).toBe('SOLD_OUT');
    expect(await Ticket.countDocuments({ event })).toBe(1);
  });
  it('bounds queued registrations and releases turns after failure', async () => {
    const calls = Array.from({ length: 64 }, (_, i) =>
      pace('test', async () => {
        if (!i) throw Error('failed');
        return i;
      }),
    );
    const results = Promise.allSettled(calls);
    await expect(pace('test', async () => 0)).rejects.toMatchObject({ status: 429 });
    expect((await results).filter((r) => r.status === 'fulfilled')).toHaveLength(63);
    expect(await pace('test', async () => 1)).toBe(1);
  });
  it('returns the same event on a retry and rejects changed input', async () => {
    const owner = await account('organiser');
    const key = randomUUID();
    const fields = eventFields();
    const first = await post('/events', owner.cookie, key).send(fields).expect(201);
    const again = await post('/events', owner.cookie, key).send(fields).expect(200);
    expect(again.body).toEqual(first.body);
    await post('/events', owner.cookie, key)
      .send({ ...fields, name: 'Changed' })
      .expect(409);
    expect(await Event.countDocuments({ owner: owner.id })).toBe(1);
  });
  it('deduplicates parallel registration retries and binds the key to the caller', async () => {
    const owner = await account('organiser');
    const attendee = await account();
    const path = await create(owner.cookie);
    const key = randomUUID();
    const register = () => post(path + '/registrations', attendee.cookie, key).send({});
    const [a, b] = await Promise.all([register(), register()]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body).toEqual(b.body);
    const stolen = await post(path + '/registrations', owner.cookie, key)
      .send({})
      .expect(409);
    expect(stolen.body.error.code).toBe('KEY_REUSED');
    const repeated = await post(path + '/registrations', attendee.cookie)
      .send({})
      .expect(409);
    expect(repeated.body.error.code).toBe('ALREADY_REGISTERED');
    expect((await Event.findById(path.split('/').at(-1)))?.remaining).toBe(2);
  });
  it('rolls back a seat on ticket failure and a ticket claim on observation failure', async () => {
    const owner = await account('organiser');
    const path = await create(owner.cookie, 1);
    const event = path.slice('/events/'.length);
    const key = randomUUID();
    const reserve = () => post(path + '/registrations', owner.cookie, key).send({});
    await rejectInserts(Ticket.collection.name, async () => {
      const failure = await reserve().expect(500);
      expect(failure.body.error.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(failure.body)).not.toContain('blockedByTest');
    });
    expect((await Event.findById(event))?.remaining).toBe(1);
    expect(await Registration.countDocuments({ event })).toBe(0);
    expect(await Ticket.countDocuments({ event })).toBe(0);
    const issued = await reserve().expect(201);
    const input = observation(issued.body.data.ticketId);
    const admit = () => post(path + '/scans', owner.cookie).send(input);
    await rejectInserts(Scan.collection.name, async () => {
      await admit().expect(500);
    });
    expect(await Ticket.findOne({ event }).lean()).toMatchObject({
      status: 'active',
      acceptedScanId: null,
    });
    expect(await Scan.countDocuments({ event })).toBe(0);
    expect((await admit().expect(200)).body.data.decision).toBe('accepted');
  });
  it('distinguishes wrong event, unknown, early, expired, revoked and cancelled tickets', async () => {
    const owner = await account('organiser');
    const path = await create(owner.cookie);
    const other = await create(owner.cookie);
    const issued = await post(path + '/registrations', owner.cookie)
      .send({})
      .expect(201);
    const ticketId = issued.body.data.ticketId;
    const decision = async (p: string, id: string) => {
      const response = await post(p + '/scans', owner.cookie)
        .send(observation(id))
        .expect(200);
      return response.body.data.decision;
    };
    expect(await decision(other, ticketId)).toBe('wrong_event');
    expect(await decision(path, randomUUID())).toBe('invalid');
    await Ticket.updateOne({ ticketId }, { validFrom: new Date(Date.now() + 60000) });
    expect(await decision(path, ticketId)).toBe('too_early');
    await Ticket.updateOne({ ticketId }, { validFrom: new Date(0), validUntil: new Date(1) });
    expect(await decision(path, ticketId)).toBe('expired');
    for (const status of ['revoked', 'cancelled']) {
      await Ticket.updateOne({ ticketId }, { status });
      expect(await decision(path, ticketId)).toBe(status);
    }
    expect(await Scan.countDocuments({ ticketId, decision: 'accepted' })).toBe(0);
  });
  it('rejects changed scan payloads, ignores device clock for admission and retains one observation per ID', async () => {
    const owner = await account('organiser');
    const path = await create(owner.cookie);
    const a = await post(path + '/registrations', owner.cookie)
      .send({})
      .expect(201);
    const input = { ...observation(a.body.data.ticketId), capturedAt: new Date(0).toISOString() };
    const send = (body: typeof input) => post(path + '/scans', owner.cookie).send(body);
    const [first, replay] = await Promise.all([send(input).expect(200), send(input).expect(200)]);
    expect(first.body.data.decision).toBe('accepted');
    expect(first.body).toEqual(replay.body);
    await send({ ...input, ticketId: randomUUID() }).expect(409);
    await send({ ...input, capturedAt: new Date().toISOString() }).expect(409);
    expect(await Scan.countDocuments({ scanId: input.scanId })).toBe(1);
    const unknown = observation(randomUUID());
    const retries = await Promise.all(Array.from({ length: 5 }, () => send(unknown).expect(200)));
    expect(retries.every((r) => r.body.data.decision === 'invalid')).toBe(true);
    expect(await Scan.countDocuments({ scanId: unknown.scanId })).toBe(1);
  });
});
