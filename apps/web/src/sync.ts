import { useEffect, useState } from 'react';
import { api, cache } from './api';
import { db, type RecordEntry } from './offline';

type Outcome = { scanId: string; decision: string; canonical: string | null };
const decisions = [
  'accepted',
  'duplicate',
  'cancelled',
  'revoked',
  'expired',
  'too_early',
  'wrong_event',
  'invalid',
  'policy_changed',
  'unverified',
];
async function upload(eventId: string, operator: string, rows: RecordEntry[]) {
  const scans = rows.map(({ scanId, ticketId, gateId, rosterId, capturedAt }) => ({
    scanId,
    ticketId,
    gateId,
    rosterId,
    capturedAt,
  }));
  const results = await api<(Outcome | { scanId: string; error: string })[]>(
    'events/' + eventId + '/sync',
    { operator, scans },
    undefined,
    AbortSignal.timeout(20000),
  );
  if (!Array.isArray(results) || results.length !== rows.length)
    throw new Error('Incomplete acknowledgement');
  let blocked = false;
  await db.transaction('rw', db.outbox, db.acknowledgements, async () => {
    for (const [index, row] of rows.entries()) {
      const result = results[index];
      if (!result || result.scanId !== row.scanId) throw new Error('Unexpected scan ID');
      if ('error' in result) {
        blocked = true;
        continue;
      }
      if (
        !decisions.includes(result.decision) ||
        (result.decision === 'accepted'
          ? result.canonical !== row.scanId
          : result.decision === 'duplicate'
            ? typeof result.canonical !== 'string'
            : result.canonical !== null)
      )
        throw new Error('Incomplete decision');
      if (!(await db.outbox.get(row.scanId))) continue;
      await db.acknowledgements.add({
        scanId: row.scanId,
        eventId,
        operator,
        gateId: row.gateId,
        decision: result.decision,
        canonical: result.canonical,
        at: Date.now(),
      });
      await db.outbox.delete(row.scanId);
    }
  });
  void cache.invalidateQueries({ queryKey: ['events', 'summary', eventId] });
  void cache.invalidateQueries({ queryKey: ['conflicts', eventId] });
  void cache.invalidateQueries({ queryKey: ['tickets'] });
  return blocked;
}

export function useSync(operator?: string) {
  const [status, setStatus] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    setStatus('');
    if (!operator) return;
    const user = operator;
    let disposed = false,
      running = false,
      failures = 0,
      timer: number | undefined;
    async function run() {
      if (disposed || running || !navigator.onLine) return;
      running = true;
      window.clearTimeout(timer);
      try {
        const ids = await db.outbox.where('operator').equals(user).primaryKeys();
        let blocked = false;
        for (let start = 0; start < ids.length; start += 20) {
          if (disposed || !navigator.onLine) return;
          setStatus(
            'Syncing ' + (start + 1) + '–' + Math.min(ids.length, start + 20) + ' of ' + ids.length,
          );
          const records = await db.observations.bulkGet(ids.slice(start, start + 20));
          const groups = new Map<string, RecordEntry[]>();
          for (const row of records) {
            if (!row || row.operator !== user) {
              blocked = true;
              continue;
            }
            const group = groups.get(row.eventId) ?? [];
            group.push(row);
            groups.set(row.eventId, group);
          }
          for (const [eventId, rows] of groups) {
            if (disposed || !navigator.onLine) return;
            if (await upload(eventId, user, rows)) blocked = true;
          }
        }
        failures = 0;
        if (!disposed)
          setStatus(blocked ? 'Some scans need attention. Check your assignment and retry.' : '');
      } catch {
        if (disposed) return;
        const delay =
          Math.min(60000, 2000 * 2 ** Math.min(5, failures++)) * (0.5 + Math.random() * 0.5);
        setStatus('Sync interrupted. Keeping pending scans and retrying automatically.');
        timer = window.setTimeout(run, delay);
      } finally {
        running = false;
      }
    }
    const wake = () => {
      if (!document.hidden) void run();
    };
    window.addEventListener('online', run);
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    void run();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', run);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [operator, attempt]);
  return { status, retry: () => retry((i) => i + 1) };
}
