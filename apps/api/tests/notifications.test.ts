import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { account, apiFixture } from './fixtures.js';
import { Notice } from '../src/features/notifications/inbox.js';
import { deliver, mailbox, redisConnection } from '../src/features/notifications/jobs.js';
import { Registration, Ticket } from '../src/features/registrations/models.js';

const { create, post, client } = apiFixture();
async function setup() {
  const owner = await account('organiser');
  const path = await create(owner.cookie);
  await post(path + '/registrations', owner.cookie)
    .send({})
    .expect(201);
  const registration = await Registration.findOne({ attendee: owner.id }).orFail();
  const notice = await Notice.create({
    attendee: owner.id,
    event: registration.event,
    registration: registration._id,
  });
  return { owner, notice };
}
it('only lets the recipient view and acknowledge a promotion', async () => {
  const { owner, notice } = await setup();
  const stranger = await account();
  const read = (cookie: string) =>
    post('/notifications/' + notice.id + '/read', cookie)
      .send({})
      .expect(204);
  const list = async (cookie: string) =>
    (await client.get('/api/v1/notifications').set('Cookie', cookie).expect(200)).body.data;
  expect(await list(stranger.cookie)).toEqual([]);
  await read(stranger.cookie);
  expect(await list(owner.cookie)).toHaveLength(1);
  await read(owner.cookie);
  await read(owner.cookie);
  expect(await list(owner.cookie)).toEqual([]);
});
it('recovers a failed preview and serializes competing delivery attempts', async () => {
  const { notice } = await setup();
  const send = vi.fn().mockRejectedValueOnce(new Error('interrupted')).mockResolvedValue(undefined);
  await expect(deliver(notice.id, send)).rejects.toThrow('Promotion preview failed');
  await deliver(notice.id, send);
  expect(send).toHaveBeenCalledTimes(1);
  await Notice.updateOne({ _id: notice.id }, { due: new Date(0) });
  await Promise.all([deliver(notice.id, send), deliver(notice.id, send)]);
  await deliver(notice.id, send);
  expect(send).toHaveBeenCalledTimes(2);
  expect((await Notice.findById(notice.id).orFail()).preview).toBe('written');
});
it('stops retrying after the fifth failure and keeps the inbox item unread', async () => {
  const { notice } = await setup();
  const send = vi.fn().mockRejectedValue(new Error('unavailable'));
  for (let attempt = 1; attempt <= 5; attempt++) {
    await Notice.updateOne({ _id: notice.id }, { due: new Date(0) });
    await expect(deliver(notice.id, send)).rejects.toThrow('Promotion preview failed');
  }
  await Notice.updateOne({ _id: notice.id }, { due: new Date(0) });
  await deliver(notice.id, send);
  expect(send).toHaveBeenCalledTimes(5);
  const result = await Notice.findById(notice.id).orFail();
  expect(result.preview).toBe('failed');
  expect(result.readAt).toBeUndefined();
});
it('skips withdrawn tickets and rejects plaintext redis connections', async () => {
  expect(() => redisConnection('redis://example.test')).toThrow();
  const { notice } = await setup();
  await Ticket.updateOne({ registration: notice.registration }, { status: 'revoked' });
  const send = vi.fn();
  await deliver(notice.id, send);
  expect(send).not.toHaveBeenCalled();
  expect((await Notice.findById(notice.id).orFail()).preview).toBe('skipped');
});
it('writes a single private preview on replay without a ticket code', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gategrid-preview-'));
  try {
    const send = mailbox('https://gategrid.example', dir);
    const id = randomUUID();
    await send(id, 'test@example.test', 'Demo');
    await send(id, 'test@example.test', 'Demo');
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const message = await readFile(join(dir, files[0]!), 'utf8');
    expect(message).toContain('https://gategrid.example/tickets');
    expect(message).not.toContain(id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
