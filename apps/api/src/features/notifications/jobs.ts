import { mkdir, writeFile, rename } from 'node:fs/promises';
import type { ConnectionOptions } from 'bullmq';
import { Notice } from './inbox.js';
import { User } from '../auth/models.js';
import { Ticket } from '../registrations/models.js';
import { Event } from '../events/models.js';

export function redisConnection(value: string): ConnectionOptions {
  if (!URL.canParse(value)) throw Error('Invalid Redis endpoint');
  const url = new URL(value);
  if (
    url.protocol !== 'rediss:' ||
    !url.hostname ||
    ['localhost', '[::1]', '0.0.0.0'].includes(url.hostname) ||
    url.hostname.startsWith('127.') ||
    !url.password ||
    url.search ||
    url.hash ||
    !['', '/'].includes(url.pathname)
  )
    throw Error('A hosted TLS Redis endpoint is required');
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: decodeURIComponent(url.username || 'default'),
    password: decodeURIComponent(url.password),
    tls: { servername: url.hostname },
  };
}

type Preview = (id: string, email: string, name: string) => Promise<void>;
export function mailbox(origin: string, directory = '.local/mail'): Preview {
  return async (id, email, name) => {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const path = directory + '/promotion-' + id + '.txt';
    const temp = path + '.tmp';
    await writeFile(
      temp,
      'To: ' +
        email +
        '\nGateGrid · Waitlist promotion\nYou received a ticket for ' +
        name +
        '. Check its current status in My tickets.\n' +
        origin +
        '/tickets\n',
      { mode: 0o600 },
    );
    await rename(temp, path);
  };
}

export async function deliver(id: string, send: Preview) {
  // Reserve one attempt. A worker crash makes this claim eligible again after a minute.
  const row = await Notice.findOneAndUpdate(
    { _id: id, preview: 'pending', due: { $lte: new Date() } },
    { $inc: { attempts: 1 }, $set: { due: new Date(Date.now() + 60000) } },
    { returnDocument: 'after' },
  );
  if (!row) return;
  const claim = { _id: id, preview: 'pending' as const, attempts: row.attempts };
  try {
    const user = await User.findById(row.attendee).select('email').lean();
    const event = await Event.findById(row.event).select('name state closesAt').lean();
    const valid =
      user &&
      event &&
      event.state !== 'cancelled' &&
      event.closesAt > new Date() &&
      (await Ticket.exists({ registration: row.registration, status: 'active' }));
    if (valid) await send(id, user.email, event.name);
    await Notice.updateOne(claim, { $set: { preview: valid ? 'written' : 'skipped' } });
  } catch {
    await Notice.updateOne(claim, {
      $set: {
        preview: row.attempts >= 5 ? 'failed' : 'pending',
        due: new Date(Date.now() + 1000 * 2 ** row.attempts),
      },
    });
    throw Error('Promotion preview failed');
  }
}

export async function startJobs(
  send: Preview,
  connection?: ConnectionOptions,
  name = 'gategrid-promotions',
) {
  let nextWarning = 0;
  const warn = () => {
    if (Date.now() < nextWarning) return;
    nextWarning = Date.now() + 60000;
    console.warn('Promotion jobs unavailable. Check worker configuration.');
  };
  const bull = connection ? await import('bullmq') : undefined;
  const queue = bull && connection ? new bull.Queue(name, { connection }) : undefined;
  const worker =
    bull && connection
      ? new bull.Worker(name, async (job) => deliver(job.data.id, send), {
          connection,
          concurrency: 3,
        })
      : undefined;
  queue?.on('error', warn);
  worker?.on('error', warn);
  let running = false;
  async function dispatch() {
    if (running) return;
    running = true;
    try {
      const rows = await Notice.find({ preview: 'pending', due: { $lte: new Date() } })
        .sort({ due: 1 })
        .limit(50)
        .select('_id');
      for (const row of rows) {
        const id = String(row._id);
        if (queue)
          await queue.add(
            'preview',
            { id },
            {
              jobId: id,
              removeOnComplete: true,
              removeOnFail: true,
              attempts: 5,
              backoff: { type: 'exponential', delay: 2500 },
            },
          );
        else await deliver(id, send).catch(warn);
      }
    } finally {
      running = false;
    }
  }
  const tick = () => void dispatch().catch(warn);
  const timer = setInterval(tick, 15000);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    await worker?.close();
    await queue?.close();
  };
}
