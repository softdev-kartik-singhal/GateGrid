import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Camera as CameraIcon, ScanLine, CircleCheck, CircleX, Wifi, WifiOff } from 'lucide-react';
import { Camera } from './Camera';
import { api, cache, useMe } from './api';
import type { Gate } from './Team';

type Assignment = { id: string; name: string; gates: Gate[] };
type Attempt = { ticketId: string; gateId: string; scanId: string; capturedAt: string };
const labels = {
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
export function Scanner() {
  const me = useMe();
  const [params] = useSearchParams();
  const events = useQuery({
    queryKey: ['scanner', me.data?.userId],
    queryFn: () => api<Assignment[]>('events/scanner'),
    enabled: !!me.data,
  });
  const [selected, choose] = useState(params.get('event') ?? '');
  const event = selected ? events.data?.find((e) => e.id === selected) : events.data?.[0];
  if (me.isLoading) return <p>Loading…</p>;
  if (!me.data) return <Navigate to="/login?next=/scanner" replace />;
  return (
    <section className="scanner">
      <h2>Gate scanner</h2>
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
}: {
  event: Assignment;
  events: Assignment[];
  choose: (id: string) => void;
}) {
  const [gate, select] = useState(event.gates[0]!.id);
  const [online, connected] = useState(navigator.onLine);
  const [camera, show] = useState(false),
    [id, enter] = useState(''),
    [warning, warn] = useState('');
  useEffect(() => {
    function update() {
      connected(navigator.onLine);
      if (!navigator.onLine) show(false);
    }
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const scan = useMutation({
    networkMode: 'always',
    mutationFn: (body: Attempt) =>
      api<{ decision: keyof typeof labels }>('events/' + event.id + '/scans', body),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['events', 'summary', event.id] });
      void cache.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
  const result = scan.data?.decision;
  const blocked = !online || scan.isPending;
  function read(raw: string) {
    show(false);
    const ticketId = raw.trim();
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
          {online ? 'Online validation required' : 'Offline · Pause entry'}
        </b>
      </div>
      <div className="assignments">
        <label>
          Event
          <select
            value={event.id}
            disabled={!scan.isIdle || camera}
            onChange={(e) => {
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
            disabled={!scan.isIdle || camera}
            onChange={(e) => {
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
      {!online && <p role="alert">No offline admissions. Reconnect before scanning.</p>}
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
          <div role="status" className={'decision ' + (result === 'accepted' ? 'yes' : 'no')}>
            {result === 'accepted' ? <CircleCheck /> : <CircleX />}
            <h2>{labels[result]}</h2>
            <b>{result === 'accepted' ? 'Admit one attendee' : 'Do not admit'}</b>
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
