import { usePresence } from './presence';
import { SyncPanel, type SyncState } from './SyncPanel';
import {
  db,
  useStorage,
  prepareShell,
  beginPreparation,
  saveRoster,
  observe,
  pendingTicket,
  currentRoster,
  lockRoster,
  usable,
  type Snapshot,
  type Attempt,
  type Roster,
} from './offline';
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Camera as CameraIcon, ScanLine, CircleCheck, CircleX, Wifi, WifiOff } from 'lucide-react';
import { Camera } from './Camera';
import { api, cache, useMe } from './api';
import type { Gate } from './Team';

type Assignment = { id: string; name: string; policy: string; gates: Gate[] };

const labels = {
  provisional: 'Provisional entry',
  localDuplicate: 'Already scanned on this device',
  missing: 'Ticket absent from roster',
  unavailable: 'Offline authorisation expired',
  storage: 'Could not save scan',
  accepted: 'Admission confirmed',
  duplicate: 'Already checked in',
  invalid: 'Unknown ticket',
  wrong_event: 'Wrong event',
  expired: 'Ticket expired',
  too_early: 'Entry has not opened',
  revoked: 'Ticket revoked',
  cancelled: 'Ticket cancelled',
};
const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function Scanner({ sync }: { sync: SyncState }) {
  const me = useMe();
  const [online, connected] = useState(navigator.onLine);
  const [, refresh] = useState(0);
  const { roster, pending, failed } = useStorage(me.data?.userId);
  useEffect(() => {
    function update() {
      connected(navigator.onLine);
      refresh((x) => x + 1);
    }
    function recover() {
      if (!online && navigator.onLine) {
        const id = currentRoster();
        if (id)
          void api('health/ready')
            .then(() => {
              if (currentRoster() === id) lockRoster();
            })
            .catch(() => {
              /* The link returned but server reachability is still unknown. */
            });
      }
      update();
    }
    window.addEventListener('online', recover);
    window.addEventListener('offline', update);
    window.addEventListener('storage', update);
    const timer = window.setInterval(update, 2000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', recover);
      window.removeEventListener('offline', update);
      window.removeEventListener('storage', update);
    };
  }, [online]);
  const [params] = useSearchParams();
  const events = useQuery({
    queryKey: ['scanner', me.data?.userId],
    queryFn: () => api<Assignment[]>('events/scanner'),
    enabled: !!me.data,
  });
  const [selected, choose] = useState(params.get('event') ?? '');
  const event = selected ? events.data?.find((e) => e.id === selected) : events.data?.[0];
  useEffect(() => {
    if (!online || !roster || !events.data) return;
    const assignment = events.data.find((e) => e.id === roster.eventId);
    if (
      assignment?.policy !== (roster.exclusive ? 'exclusive' : 'provisional') ||
      !assignment.gates.some((g) => g.id === roster.gateId) ||
      me.data?.userId !== roster.operator
    ) {
      if (currentRoster() === roster.id) lockRoster();
    }
  }, [online, roster, events.data, me.data]);
  const active =
    roster && currentRoster() === roster.id && (!me.data || roster.operator === me.data.userId)
      ? roster
      : undefined;
  const counter = failed ? (
    <p role="alert">Local storage unavailable. Hold entry.</p>
  ) : (
    <SyncPanel
      key={me.data?.userId ?? active?.operator}
      operator={me.data?.userId ?? active?.operator ?? ''}
      pending={pending}
      online={online}
      sync={sync}
    />
  );
  if (!online && active && (!selected || selected === active.eventId)) {
    const assigned = {
      id: active.eventId,
      name: active.name,
      policy: active.exclusive ? 'exclusive' : 'provisional',
      gates: [{ id: active.gateId, name: active.gate }],
    };
    return (
      <section className="scanner">
        <h2>Gate scanner</h2>
        {counter}
        <Station
          key={active.id}
          event={assigned}
          events={[assigned]}
          choose={choose}
          online={false}
          roster={active}
          operator={active.operator}
        />
      </section>
    );
  }
  if (!online && !me.data)
    return (
      <section className="scanner">
        <h2>Gate scanner</h2>
        <p role="alert">
          {failed ? 'Local storage unavailable.' : 'No prepared roster for this event.'} Hold entry
          and reconnect.
        </p>
      </section>
    );
  if (me.isLoading) return <p>Loading…</p>;
  if (!me.data) return <Navigate to="/login?next=/scanner" replace />;
  return (
    <section className="scanner">
      <h2>Gate scanner</h2>
      {counter}
      {roster?.exclusive && roster.operator === me.data.userId && <Release roster={roster} />}
      {events.isLoading ? (
        <p>Loading assignments…</p>
      ) : events.error ? (
        <button className="btn" onClick={() => events.refetch()}>
          Retry loading assignments
        </button>
      ) : !event ? (
        <div className="panel stack">
          <b>{selected ? 'Event unavailable' : 'No assigned events'}</b>
          {selected && (
            <button className="textlink" onClick={() => choose('')}>
              Show current assignments
            </button>
          )}
          <p>Ask the organiser to assign your verified email to an entry gate.</p>
          <button className="btn" onClick={() => events.refetch()}>
            Refresh assignments
          </button>
        </div>
      ) : (
        <Station
          online={online}
          operator={me.data.userId}
          roster={active}
          key={event.id + event.gates.map((g) => g.id).join(',')}
          event={event}
          events={events.data ?? []}
          choose={choose}
        />
      )}
    </section>
  );
}

function Station({
  event,
  events,
  choose,
  online,
  roster,
  operator,
}: {
  online: boolean;
  roster: Roster | undefined;
  operator: string;
  event: Assignment;
  events: Assignment[];
  choose: (id: string) => void;
}) {
  const [gate, select] = useState(event.gates[0]!.id);

  usePresence(event.id, gate, operator, online);
  const [camera, show] = useState(false),
    [id, enter] = useState(''),
    [warning, warn] = useState('');
  const prepared = roster?.eventId === event.id && roster.gateId === gate ? roster : undefined;
  const prepare = useMutation({
    mutationFn: async () => {
      if ((await db.roster.toCollection().first())?.exclusive)
        throw new Error('Release the previous gate on this device first.');
      const generation = beginPreparation();
      await prepareShell();
      const snapshot = await api<Snapshot>('events/' + event.id + '/roster', { gateId: gate });
      if (
        snapshot.operator !== operator ||
        snapshot.eventId !== event.id ||
        snapshot.gateId !== gate
      )
        throw new Error('Assignment changed. Refresh the scanner.');
      await saveRoster(
        snapshot,
        event.name,
        event.gates.find((g) => g.id === gate)!.name,
        generation,
        () =>
          api('events/' + event.id + '/roster/activate', { rosterId: snapshot.id, gateId: gate }),
      );
    },
  });
  const scan = useMutation({
    networkMode: 'always',
    mutationFn: async (body: Attempt): Promise<{ decision: keyof typeof labels }> => {
      if (!online) {
        if (!prepared) return { decision: 'unavailable' };
        try {
          return { decision: await observe(prepared, body) };
        } catch {
          return { decision: 'storage' };
        }
      }
      if (!prepared?.exclusive) lockRoster();
      try {
        if (await pendingTicket(event.id, body.ticketId)) return { decision: 'localDuplicate' };
      } catch {
        return { decision: 'storage' };
      }
      return api<{ decision: keyof typeof labels }>('events/' + event.id + '/scans', body);
    },
    onSuccess: () => {
      if (!online) return;
      void cache.invalidateQueries({ queryKey: ['events', 'summary', event.id] });
      void cache.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
  const result = scan.data?.decision;
  const ready = prepared && usable(prepared);
  const blocked =
    (online && !!prepared?.exclusive) || (!online && !ready) || scan.isPending || prepare.isPending;
  function read(raw: string) {
    show(false);
    if (blocked || online !== navigator.onLine) return;
    const ticketId = raw.trim().toLowerCase();
    if (!valid.test(ticketId)) {
      warn('Invalid ticket format. Check the ID or try another QR code.');
      return;
    }
    warn('');
    enter('');
    scan.mutate({
      gateId: gate,
      ticketId,
      capturedAt: new Date().toISOString(),
      scanId: crypto.randomUUID(),
    });
  }
  return (
    <div className="panel stack">
      <div className="actions">
        <b className="muted">
          {online ? <Wifi /> : <WifiOff />}
          {online
            ? 'Online validation required'
            : ready
              ? 'Offline · Provisional only'
              : 'Offline · Pause entry'}
        </b>
      </div>
      <div className="assignments">
        <label>
          Event
          <select
            value={event.id}
            disabled={!online || !scan.isIdle || camera || prepare.isPending}
            onChange={(e) => {
              lockRoster();
              choose(e.target.value);
            }}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Gate
          <select
            aria-label="Entry gate"
            value={gate}
            disabled={!online || !scan.isIdle || camera || prepare.isPending}
            onChange={(e) => {
              lockRoster();
              select(e.target.value);
              enter('');
              warn('');
            }}
          >
            {event.gates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {event.policy === 'exclusive' && (
        <p>
          Exclusive gate · Only passes assigned here can enter. Check out this gate before
          disconnecting. After scanning, reconnect, sync and release the gate on this device.
        </p>
      )}
      {online &&
        (event.policy === 'provisional' || (event.policy === 'exclusive' && !prepared)) &&
        scan.isIdle &&
        !camera && (
          <>
            <button
              className="secondary"
              disabled={prepare.isPending}
              onClick={() => prepare.mutate()}
            >
              {prepare.isPending
                ? 'Saving roster…'
                : ready
                  ? 'Refresh offline roster'
                  : event.policy === 'exclusive'
                    ? 'Check out gate'
                    : 'Prepare offline scanner'}
            </button>
            {prepare.error && <p role="alert">Preparation failed. {prepare.error.message}</p>}
          </>
        )}
      {ready && (
        <p className="muted">
          Roster valid until {new Date(prepared.expires).toLocaleTimeString()}.{' '}
          {online
            ? prepared.exclusive
              ? 'Disconnect to scan this roster.'
              : 'An online scan or reconnection clears offline access.'
            : 'Other devices and recent revocations are unknown.'}
        </p>
      )}
      {!online && !ready && (
        <p role="alert">
          {prepared ? 'Roster expired or clock changed.' : 'No offline admissions.'} Reconnect
          before scanning.
        </p>
      )}
      {scan.isPending ? (
        <p role="status">Checking ticket…</p>
      ) : scan.isError ? (
        <div className="stack">
          <p role="alert">No confirmation. Hold entry. {scan.error.message}</p>
          <button className="btn" disabled={!online} onClick={() => scan.mutate(scan.variables)}>
            Retry same scan
          </button>
          <button
            onClick={() => {
              if (
                confirm(
                  'Leave this scan unresolved? Check with the organiser before admitting anyone.',
                )
              )
                scan.reset();
            }}
          >
            Refer to organiser
          </button>
        </div>
      ) : result ? (
        <>
          <div
            role="status"
            className={
              'decision ' +
              (result === 'accepted' ? 'yes' : result === 'provisional' ? 'provisional' : 'no')
            }
          >
            {result === 'accepted' ? (
              <CircleCheck />
            ) : result === 'provisional' ? (
              <Clock />
            ) : (
              <CircleX />
            )}
            <h2>{labels[result]}</h2>
            <b>
              {result === 'accepted'
                ? 'Admit one attendee'
                : result === 'provisional'
                  ? 'Saved locally · Awaiting sync'
                  : 'Do not admit'}
            </b>
          </div>
          <button className="btn" onClick={() => scan.reset()}>
            Next ticket
          </button>
        </>
      ) : (
        <>
          <div className="viewfinder">
            {camera ? (
              <Camera
                read={read}
                failed={() => {
                  show(false);
                  warn('Camera unavailable. Allow camera access or enter the ticket ID below.');
                }}
              />
            ) : (
              <>
                <ScanLine />
                <strong>Centre the QR code in the frame</strong>
              </>
            )}
          </div>
          <button
            disabled={blocked}
            className="btn"
            onClick={() => {
              warn('');
              show(!camera);
            }}
          >
            <CameraIcon />
            {camera ? 'Stop camera' : 'Start camera'}
          </button>
          {warning && <p role="alert">{warning}</p>}
          {!camera && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                read(id);
              }}
            >
              <label>
                Manual ticket ID
                <input
                  autoComplete="off"
                  required
                  value={id}
                  onChange={(e) => enter(e.target.value)}
                  placeholder="Paste or type the ticket ID"
                />
              </label>
              <button className="secondary" disabled={blocked}>
                Check ticket
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

// Seal in the same store used by observe() before requesting a handoff.
// A failed or interrupted release stays sealed and can be replayed.
function Release({ roster }: { roster: Roster }) {
  const release = useMutation({
    mutationFn: async () => {
      const count = await db.transaction('rw', db.roster, db.outbox, async () => {
        const current = await db.roster.get(roster.id);
        if (!current?.exclusive) throw new Error('Check the current roster.');
        if (
          await db.outbox
            .where('[operator+eventId]')
            .equals([current.operator, current.eventId])
            .count()
        )
          throw new Error('Finish syncing this event before releasing.');
        await db.roster.update(current.id, { sealed: true });
        return current.count ?? 0;
      });
      if (currentRoster() === roster.id) lockRoster();
      await api('events/' + roster.eventId + '/roster/release', { rosterId: roster.id, count });
      await db.transaction('rw', db.roster, db.eligible, async () => {
        await db.roster.delete(roster.id);
        if ((await db.roster.count()) === 0) await db.eligible.clear();
      });
      void cache.invalidateQueries({ queryKey: ['team', roster.eventId] });
    },
  });
  return (
    <div className="panel stack">
      <strong>
        {roster.name} · {roster.gate} checked out
      </strong>
      <p>
        Stop scanning and sync before releasing. Expiry alone keeps the gate locked. Keep this
        browser’s data until release succeeds.
      </p>
      <button disabled={release.isPending} className="secondary" onClick={() => release.mutate()}>
        Release gate
      </button>
      {release.error && <p role="alert">{release.error.message}</p>}
    </div>
  );
}
