import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { cpus, totalmem } from 'node:os';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { apiFixture, accounts, account, observation } from './fixtures.js';
import { Ticket, Registration } from '../src/features/registrations/models.js';
import { Event } from '../src/features/events/models.js';
import { Scan } from '../src/features/scans/models.js';

const image = 'grafana/k6@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';
async function conflicts() {
  const status = await mongoose.connection.db!.admin().command({ serverStatus: 1 });
  return Number(status.metrics.operation.writeConflicts);
}
async function measure(url: string, clients: number, rows: { cookie: string; body: object }[]) {
  const script = await readFile('apps/api/load/client.js', 'utf8');
  const payload = { url, clients, rows: rows.map((row) => ({ ...row, key: randomUUID() })) };
  const initial = await conflicts();
  const cpu = process.cpuUsage();
  const child = spawn('docker', [
    'run',
    '--rm',
    '--network',
    'host',
    '-i',
    image,
    'run',
    '--no-usage-report',
    '-',
  ]);
  let log = '';
  child.stderr.on('data', (chunk) => {
    log += chunk;
  });
  child.stdout.on('data', (chunk) => {
    log += chunk;
  });
  child.stdin.end('const workload=' + JSON.stringify(payload) + ';\n' + script);
  const [code] = await once(child, 'close');
  if (code !== 0) throw Error('k6 failed with exit code ' + code);
  const used = process.cpuUsage(cpu);
  const samples = Array.from(
    log.matchAll(/GG (\d+) (\d+) (\d+) ([\d.]+) (\d+) (created|accepted|duplicate|error)/g),
    (m) => ({
      index: Number(m[1]),
      start: Number(m[2]),
      end: Number(m[3]),
      ms: Number(m[4]),
      status: Number(m[5]),
      outcome: m[6]!,
    }),
  );
  expect(samples.length).toBe(rows.length);
  expect(new Set(samples.map((s) => s.index)).size).toBe(rows.length);
  const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
  const p = (n: number) => Number(sorted[Math.ceil((n * sorted.length) / 100) - 1]!.toFixed(2));
  const elapsed = Math.max(...samples.map((s) => s.end)) - Math.min(...samples.map((s) => s.start));
  const count = (name: string) => samples.filter((s) => s.outcome === name).length;
  const summary = {
    clients,
    requests: rows.length,
    p50: p(50),
    p95: p(95),
    p99: p(99),
    elapsed,
    perSecond: Number(((1000 * rows.length) / elapsed).toFixed(2)),
    created: count('created'),
    accepted: count('accepted'),
    duplicates: count('duplicate'),
    errors: count('error'),
    errorRate: count('error') / rows.length,
    writeConflicts: (await conflicts()) - initial,
    cpuMs: (used.system + used.user) / 1000,
    peakRSSKiB: process.resourceUsage().maxRSS,
  };
  return { summary, samples };
}

describe.runIf(
  process.env.GITHUB_ACTIONS === 'true' &&
    process.env.GATEGRID_LOAD === '1' &&
    process.env.GATEGRID_TEST_COMPOSE === '1',
)('isolated load', () => {
  for (const clients of [1, 5, 10]) {
    describe('clients ' + clients, () => {
      const { post, create, server } = apiFixture();
      it('checks registration, admission and sync invariants', async () => {
        const address = server.address();
        if (!address || typeof address === 'string') throw Error('Missing test server');
        const owner = await account('organiser');
        const path = await create(owner.cookie, 120);
        const event = path.split('/').pop()!;
        const url = 'http://127.0.0.1:' + address.port + '/api/v1' + path;
        const users = await accounts(120);
        const registration = await measure(
          url + '/registrations',
          clients,
          users.map((u) => ({ cookie: u.cookie, body: {} })),
        );
        const tickets = await Ticket.find({ event }).lean();
        expect(tickets.length).toBe(120);
        expect(await Registration.countDocuments({ event })).toBe(120);
        expect((await Event.findById(event).orFail()).remaining).toBe(0);
        const ids = tickets.map((t) => t.ticketId);
        const scan = await measure(
          url + '/scans',
          clients,
          [...ids.slice(0, 100), ...ids.slice(0, 20)].map((id) => ({
            cookie: owner.cookie,
            body: observation(id),
          })),
        );
        await post(path + '/team', owner.cookie)
          .send({ action: 'policy', policy: 'provisional' })
          .expect(200);
        const roster = await post(path + '/roster', owner.cookie)
          .send({ gateId: 'main' })
          .expect(200);
        const scans = ids
          .slice(100)
          .map((id) => ({ ...observation(id), rosterId: roster.body.data.id }));
        const start = performance.now();
        const synced = await post(path + '/sync', owner.cookie)
          .send({ operator: owner.id, scans })
          .expect(200);
        const syncMs = Number((performance.now() - start).toFixed(2));
        const accepted = await Scan.find({ event, decision: 'accepted' })
          .select('ticketId scanId')
          .lean();
        const canonical = new Map(accepted.map((s) => [s.ticketId, s.scanId]));
        const checked = await Ticket.find({ event, status: 'checked_in' }).lean();
        const duplicateAdmissions = accepted.length - canonical.size;
        const summary = {
          registration: registration.summary,
          scan: scan.summary,
          syncMs,
          duplicateAdmissions,
        };
        await mkdir('benchmark-results', { recursive: true });
        await writeFile(
          'benchmark-results/' + clients + '.json',
          JSON.stringify(
            {
              sha: process.env.GITHUB_SHA,
              image,
              node: process.version,
              cpu: cpus()[0]?.model,
              cores: cpus().length,
              memory: totalmem(),
              mongo: (await mongoose.connection.db!.admin().command({ buildInfo: 1 })).version,
              summary,
              registration: registration.samples,
              scan: scan.samples,
            },
            null,
            2,
          ),
        );
        expect(registration.summary.created).toBe(120);
        expect(scan.summary).toMatchObject({ accepted: 100, duplicates: 20, errors: 0 });
        expect(synced.body.data.map((s: { decision: string }) => s.decision)).toEqual(
          Array(20).fill('accepted'),
        );
        expect(checked.length).toBe(120);
        expect(checked.every((t) => t.acceptedScanId === canonical.get(t.ticketId))).toBe(true);
        expect(duplicateAdmissions).toBe(0);
        expect(await Scan.countDocuments({ event })).toBe(140);
      }, 150000);
    });
  }
});
