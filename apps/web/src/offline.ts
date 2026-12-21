import Dexie, { type Table, liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export type Snapshot = {
  exclusive?: boolean;
  sealed?: boolean;
  count?: number;
  id: string;
  eventId: string;
  gateId: string;
  operator: string;
  issued: number;
  expires: number;
  hashes: string[];
};
export type Attempt = { ticketId: string; gateId: string; scanId: string; capturedAt: string };
export type Roster = Omit<Snapshot, 'hashes'> & { name: string; gate: string; last: number };
export type RecordEntry = Attempt & { operator: string; eventId: string; rosterId: string };
class ScannerDB extends Dexie {
  roster!: Table<Roster, string>;
  eligible!: Table<{ hash: string }, string>;
  used!: Table<{ eventId: string; ticketId: string; scanId: string }, [string, string]>;
  observations!: Table<RecordEntry, string>;
  outbox!: Table<{ scanId: string; operator: string; eventId: string }, string>;
  acknowledgements!: Table<
    {
      scanId: string;
      operator: string;
      eventId: string;
      gateId: string;
      decision: string;
      canonical: string | null;
      at: number;
    },
    string
  >;
  constructor() {
    super('gategrid');
    this.version(1).stores({
      roster: 'id',
      eligible: 'hash',
      used: '[eventId+ticketId]',
      observations: 'scanId',
      outbox: 'scanId,operator',
    });
    this.version(2).stores({ acknowledgements: 'scanId,[operator+at]' });
    this.version(3)
      .stores({ outbox: 'scanId,operator,[operator+eventId]' })
      .upgrade(async (tx) => {
        const outbox = tx.table('outbox');
        const pending = await outbox.toArray();
        for (const row of pending) {
          const observation = await tx.table('observations').get(row.scanId);
          if (!observation) throw new Error('Missing queued observation');
          await outbox.update(row.scanId, { eventId: observation.eventId });
        }
      });
  }
}
export const db = new ScannerDB();
const key = 'gategrid.activeRoster';
export function lockRoster() {
  try {
    localStorage.removeItem(key);
  } catch {
    /* A blocked store cannot unlock offline entry. */
  }
}
export function currentRoster() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function usable(r: Roster) {
  const now = Date.now();
  return (
    !r.sealed && now >= r.last && now >= r.issued && now < r.expires && currentRoster() === r.id
  );
}
export async function prepareShell() {
  if (!navigator.serviceWorker)
    throw new Error('Offline setup needs browser support and HTTPS or localhost.');
  await navigator.serviceWorker.register('/sw.js');
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Scanner download timed out. Retry while online.')), 15000),
    ),
  ]);
}
export function beginPreparation() {
  const generation = crypto.randomUUID();
  localStorage.setItem(key, generation);
  return generation;
}
export async function saveRoster(
  snapshot: Snapshot,
  name: string,
  gate: string,
  generation: string,
  activate: () => Promise<{ hashes: string[] }>,
) {
  const { hashes, ...fields } = snapshot;
  const last = Date.now();
  if (last < fields.issued || last >= fields.expires)
    throw new Error('Check the device clock and refresh the roster.');
  await db.transaction('rw', db.roster, db.eligible, async () => {
    if ((await db.roster.toCollection().first())?.exclusive)
      throw new Error('Release the previous gate first.');
    await db.roster.clear();
    await db.eligible.clear();
    await db.roster.add({ ...fields, name, gate, last });
    await db.eligible.bulkAdd(hashes.map((hash) => ({ hash })));
  });
  if (fields.exclusive) {
    const activated = await activate();
    await db.transaction('rw', db.roster, db.eligible, async () => {
      const stored = await db.roster.get(fields.id);
      if (!stored || stored.sealed) throw new Error('Checkout interrupted. Check gate status.');
      await db.eligible.bulkAdd(activated.hashes.map((hash) => ({ hash })));
    });
  }
  if (currentRoster() !== generation)
    throw new Error('Preparation interrupted. Check your login and try again.');
  localStorage.setItem(key, fields.id);
}
export function useStorage(operator?: string) {
  const [state, set] = useState<{ roster?: Roster | undefined; pending: number; failed?: boolean }>(
    { pending: 0 },
  );
  useEffect(() => {
    const sub = liveQuery(async () => {
      const roster = await db.roster.toCollection().first();
      const user = operator ?? roster?.operator;
      const pending = user ? await db.outbox.where('operator').equals(user).count() : 0;
      return { roster, pending };
    }).subscribe({ next: set, error: () => set({ pending: 0, failed: true }) });
    return () => sub.unsubscribe();
  }, [operator]);
  return state;
}
export async function pendingTicket(eventId: string, ticketId: string) {
  return !!(await db.used.get([eventId, ticketId]));
}
export async function observe(roster: Roster, attempt: Attempt) {
  const bytes = new TextEncoder().encode(roster.id + ':' + attempt.ticketId);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const { ticketId, scanId } = attempt;
  const { eventId, operator } = roster;
  // Hash before opening the transaction. Awaiting browser crypto inside it can let IndexedDB auto-commit.
  return db.transaction(
    'rw',
    [db.roster, db.eligible, db.used, db.observations, db.outbox],
    async () => {
      const active = await db.roster.get(roster.id);
      if (
        !active ||
        !usable(active) ||
        active.operator !== operator ||
        active.eventId !== eventId ||
        active.gateId !== attempt.gateId ||
        navigator.onLine
      )
        return 'unavailable' as const;
      if (await pendingTicket(eventId, ticketId)) return 'localDuplicate' as const;
      if (!(await db.eligible.get(hash))) return 'missing' as const;
      await db.roster.update(active.id, { last: Date.now(), count: (active.count ?? 0) + 1 });
      await db.used.add({ eventId, ticketId, scanId });
      await db.observations.add({ ...attempt, eventId, operator, rosterId: active.id });
      await db.outbox.add({ scanId, operator, eventId });
      if (!usable(active)) throw new Error('Roster expired');
      return 'provisional' as const;
    },
  );
}
