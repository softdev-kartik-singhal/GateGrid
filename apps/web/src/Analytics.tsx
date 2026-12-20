import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, RefreshCw, Radio, TriangleAlert } from 'lucide-react';
import { api, cache } from './api';

type Dashboard = {
  asOf: string;
  name: string;
  registered: number;
  confirmed: number;
  capacity: number;
  duplicates: number;
  conflicts: number;
  open: number;
  observed: number;
  reconciled: number;
  gates: {
    id: string;
    name: string;
    observed: number;
    confirmed: number;
    duplicates: number;
    reconciled: number;
  }[];
  timeline: { from: string; count: number }[];
  devices: {
    label: string;
    gate: string;
    lastSeen: string;
    active: boolean;
    pending: number | null;
  }[];
  recent: { at: string; decision: string; gate: string; offline: boolean }[];
};
const clock = (s: string) =>
  new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const percent = (n: number, total: number) =>
  total ? Math.round((1000 * n) / total) / 10 + '%' : '—';

export function Analytics({ id }: { id: string }) {
  const [live, setLive] = useState(false);
  const [notice, announce] = useState('');
  const { data, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['analytics', id],
    queryFn: () => api<Dashboard>('events/' + id + '/analytics'),
    refetchInterval: 15000,
  });
  useEffect(() => {
    let closed = false,
      stop = () => {};
    void import('socket.io-client')
      .then(({ io }) => {
        if (closed) return;
        const socket = io({ auth: { event: id }, transports: ['websocket'] });
        const refresh = () => void cache.invalidateQueries({ queryKey: ['analytics', id] });
        socket.on('connect', () => {
          setLive(true);
          refresh();
        });
        socket.on('changed', refresh);
        socket.on('disconnect', () => setLive(false));
        const offline = () => {
          socket.disconnect();
          setLive(false);
        };
        const online = () => socket.connect();
        window.addEventListener('offline', offline);
        window.addEventListener('online', online);
        stop = () => {
          window.removeEventListener('offline', offline);
          window.removeEventListener('online', online);
          socket.disconnect();
        };
      })
      .catch(() => setLive(false));
    return () => {
      closed = true;
      stop();
    };
  }, [id]);
  const last = useRef<Dashboard | null>(null);
  useEffect(() => {
    if (!data) return;
    const previous = last.current;
    if (previous && data.open > previous.open)
      announce('New sync conflict. Review it under My events.');
    else if (previous && data.confirmed > previous.confirmed)
      announce('Confirmed attendance increased to ' + data.confirmed + '.');
    else announce('');
    last.current = data;
  }, [data]);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const fresh = live && !error && now - dataUpdatedAt < 45000;
  const devices =
    data?.devices.map((d) => ({
      ...d,
      active:
        fresh &&
        d.active &&
        Date.parse(data.asOf) - Date.parse(d.lastSeen) + Math.max(0, now - dataUpdatedAt) < 45000,
    })) ?? [];
  const active = devices.filter((d) => d.active).length;
  const peak = Math.max(1, ...(data?.timeline.map((b) => b.count) ?? []));
  return (
    <section className="analytics stack">
      <div className="actions">
        <Link className="textlink" to="/organise">
          <ArrowLeft /> My events
        </Link>
        <button className="secondary" disabled={isFetching} onClick={() => void refetch()}>
          <RefreshCw />
          Refresh totals
        </button>
        {data && (
          <a className="btn" href={'/api/v1/events/' + id + '/analytics.csv'} download>
            <Download />
            Export CSV
          </a>
        )}
      </div>
      {error && <p role="alert">Could not refresh attendance. {error.message}</p>}
      {!data && !error && <p>Loading attendance…</p>}
      {data && (
        <>
          <div className="opsHero">
            <div>
              <span className="opsLive">
                <Radio />
                {fresh ? 'Live updates' : 'Live feed unavailable · Last snapshot'}
              </span>
              <h2>{data.name}</h2>
              <p>Attendance as of {clock(data.asOf)} · Server time shown locally</p>
            </div>
            <div>
              <strong>
                {data.confirmed} <small>/ {data.capacity}</small>
              </strong>
              <p>{percent(data.confirmed, data.capacity)} capacity used</p>
              <progress aria-label="Capacity used" value={data.confirmed} max={data.capacity} />
            </div>
          </div>
          <div className="opsStats">
            {[
              ['Registered', data.registered],
              ['Check-in rate', percent(data.confirmed, data.registered)],
              ['Duplicates', data.duplicates],
              ['Conflicts', data.conflicts],
              ['Scanners online', fresh ? active : '—'],
            ].map(([label, value]) => (
              <div key={label} className="panel">
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div role="status" className="opsNotice">
            {notice}
          </div>
          {data.open > 0 && (
            <Link className="textlink" to="/organise">
              <TriangleAlert />
              {data.open} open conflicts · Review under My events
            </Link>
          )}
          <div className="opsGrid">
            <section className="panel stack">
              <h3>Confirmed entries</h3>
              <p>Last hour · Five-minute intervals by server receipt</p>
              <div className="opsChart">
                {data.timeline.map((bucket) => (
                  <div
                    key={bucket.from}
                    title={clock(bucket.from) + ' · ' + bucket.count + ' confirmed'}
                    aria-label={clock(bucket.from) + ' · ' + bucket.count + ' confirmed'}
                  >
                    <small>{bucket.count}</small>
                    <i style={{ height: Math.max(2, (bucket.count / peak) * 85) + '%' }} />
                  </div>
                ))}
              </div>
              <div className="opsLine">
                <small>60 min ago</small>
                <small>30 min ago</small>
                <small>Now</small>
              </div>
            </section>
            <section className="panel stack">
              <h3>Attendance by gate</h3>
              {data.gates.map((g) => (
                <div key={g.id}>
                  <div className="opsLine">
                    <b>{g.name}</b>
                    <strong>{g.confirmed} confirmed</strong>
                  </div>
                  <progress
                    aria-label={g.name}
                    max={Math.max(1, data.confirmed)}
                    value={g.confirmed}
                  />
                  <small>
                    {g.observed} scans · {g.duplicates} duplicates · {g.reconciled} synced
                  </small>
                </div>
              ))}
            </section>
            <section className="panel stack">
              <h3>Scanner health</h3>
              <p>Sessions seen in 24 hours · Queues last reported for this event</p>
              {!devices.length && <p>No scanner reports yet.</p>}
              {devices.map((d) => (
                <div key={d.label} className="opsRow">
                  <div>
                    <b>
                      {d.gate} · {d.label}
                    </b>
                    <p>Last seen {clock(d.lastSeen)}</p>
                  </div>
                  <div>
                    <b>{d.active ? 'Connected' : 'Stale'}</b>
                    <p>
                      {d.active && d.pending !== null ? d.pending + ' pending' : 'Queue unknown'}
                    </p>
                  </div>
                </div>
              ))}
            </section>
            <section className="panel stack">
              <h3>Recent activity</h3>
              <p>
                {data.observed} observations · {data.reconciled} synced from offline scanners
              </p>
              {!data.recent.length && <p>No scans received yet.</p>}
              {data.recent.map((r, i) => (
                <div key={i} className="opsRow">
                  <div>
                    <b>{r.decision.replaceAll('_', ' ')}</b>
                    <p>
                      {r.gate} · {r.offline ? 'Synced' : 'Online'}
                    </p>
                  </div>
                  <small>{clock(r.at)}</small>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
