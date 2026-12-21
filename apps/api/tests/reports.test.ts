import { it, expect } from 'vitest';
import { account, apiFixture, eventFields, observation } from './fixtures.js';
import { User } from '../src/features/auth/models.js';
import { startSession } from '../src/features/auth/service.js';
import { sessionName } from '../src/features/auth/routes.js';
import { changeAdmin } from '../src/features/admin/service.js';
import { Ticket, Waiting } from '../src/features/registrations/models.js';

const { post, client, create } = apiFixture();
const input = {
  category: 'misleading',
  details: 'Venue address differs from the invitation.',
  revision: 0,
};
async function grant(id: string) {
  const user = await User.findByIdAndUpdate(id, { verified: true }).orFail();
  await changeAdmin(['grant', id]);
  return sessionName + '=' + (await startSession(user._id, user.version + 1));
}
const queue = (cookie: string, view = 'pending') =>
  client.get('/api/v1/admin/reports?view=' + view).set('Cookie', cookie);
const decide = (cookie: string, id: string, decision: string, revision = 0) =>
  post('/admin/reports/review', cookie).send({
    id,
    decision,
    revision,
    rationale: 'Checked with the venue.',
  });

it('restricts private reports, deduplicates submissions and requires independent review', async () => {
  const owner = await account('organiser'),
    guest = await account(),
    other = await account();
  const user = await User.findById(guest.id).orFail();
  const fields = { ...eventFields(), visibility: 'private', invitations: [user.email] };
  const result = await post('/events', owner.cookie).send(fields).expect(201);
  const url = '/events/' + result.body.data.eventId + '/reports';
  const send = (cookie: string) => post(url, cookie).send(input);
  await send('').expect(401);
  await send(other.cookie).expect(404);
  await send(owner.cookie).expect(403);
  await send(guest.cookie).expect(404);
  await User.updateOne({ _id: user._id }, { verified: true });
  const duplicates = await Promise.all([send(guest.cookie), send(guest.cookie)]);
  expect(duplicates.map((r) => r.status).sort()).toEqual([204, 409]);
  await queue(owner.cookie).expect(403);
  const reporter = await grant(guest.id);
  const pending = await queue(reporter).expect(200);
  const item = pending.body.data.items.find(
    (r: { name: string; details: string }) => r.name === fields.name && r.details === input.details,
  );
  expect(item.canReview).toBe(false);
  for (const value of [user.email, guest.id, owner.id, 'invitations'])
    expect(pending.text).not.toContain(value);
  await decide(reporter, item.id, 'dismiss').expect(403);
  await decide(await grant(owner.id), item.id, 'cancel').expect(403);
  const reviewer = await grant(other.id);
  await decide(reviewer, item.id, 'dismiss').expect(204);
  await decide(reviewer, item.id, 'cancel').expect(409);
  expect((await queue(reviewer, 'history')).body.data.items[0]).toMatchObject({
    decision: 'dismiss',
    reviewerSuffix: other.id.slice(-6),
  });
});

it('rejects outdated cancellation and preserves confirmed entries during competing reviews', async () => {
  const owner = await account('organiser'),
    guest = await account(),
    waiting = await account();
  const reviewer = await grant((await account()).id);
  const path = await create(owner.cookie, 2);
  const send = (cookie: string) =>
    post(path + '/reports', cookie).send({ ...input, details: 'Duplicate conference' });
  await send(guest.cookie).expect(204);
  const report = (await queue(reviewer)).body.data.items.find(
    (r: { details: string }) => r.details === 'Duplicate conference',
  );
  await post(path + '/change', owner.cookie)
    .send({ action: 'save', revision: 0, event: { ...eventFields(2), name: 'Updated conference' } })
    .expect(200);
  await decide(reviewer, report.id, 'cancel').expect(409);
  const reserve = async (cookie: string) =>
    (
      await post(path + '/registrations', cookie)
        .send({})
        .expect(201)
    ).body.data.ticketId;
  const first = await reserve(owner.cookie),
    second = await reserve(guest.cookie);
  await post(path + '/scans', owner.cookie)
    .send(observation(first))
    .expect(200);
  await post(path + '/waitlist', waiting.cookie)
    .send({ action: 'join' })
    .expect(200);
  const race = await Promise.all([
    decide(reviewer, report.id, 'cancel', 1),
    decide(reviewer, report.id, 'cancel', 1),
  ]);
  expect(race.map((r) => r.status).sort()).toEqual([204, 409]);
  expect((await Ticket.findOne({ ticketId: first }).orFail()).status).toBe('checked_in');
  expect((await Ticket.findOne({ ticketId: second }).orFail()).status).toBe('cancelled');
  expect(await Waiting.countDocuments({ attendee: waiting.id })).toBe(0);
  await send(guest.cookie).expect(404);
});
