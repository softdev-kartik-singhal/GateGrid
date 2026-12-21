import { ReportQueue } from './ReportQueue';
import { AccountControls, reasons } from './AccountControls';
import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { api, useMe } from './api';

const actions = {
  grant: 'Access granted',
  revoke: 'Access revoked',
  suspend: 'Account suspended',
  reactivate: 'Account reactivated',
};
type Summary = {
  at: string;
  accounts: number;
  admins: number;
  openEvents: number;
  registrations: number;
  admissions: number;
  unresolved: number;
  changes: {
    at: string;
    action: keyof typeof actions;
    source: 'cli' | 'admin';
    actorSuffix?: string;
    reason?: keyof typeof reasons;
    accountSuffix: string;
  }[];
};

export default function Admin() {
  const me = useMe();
  const report = useQuery({
    queryKey: ['admin', me.data?.userId],
    queryFn: ({ signal }) => api<Summary>('admin/overview', undefined, undefined, signal),
    enabled: !!me.data?.admin,
    gcTime: 0,
  });
  if (me.isPending) return <p>Checking access…</p>;
  if (me.error) return <p role="alert">Could not confirm access.</p>;
  if (!me.data) return <Navigate to="/login?next=/admin" replace />;
  if (!me.data.admin) return <p role="alert">Platform administrator access required.</p>;
  if (report.error)
    return (
      <div role="alert" className="panel stack">
        Could not load platform data.
        <button className="secondary" onClick={() => report.refetch()}>
          Retry
        </button>
      </div>
    );
  const data = report.data;
  if (!data) return <p role="status">Loading platform data…</p>;
  const metrics = [
    ['Accounts', data.accounts],
    ['Administrators', data.admins],
    ['Registrations', data.registrations],
    ['Confirmed entries', data.admissions],
    ['Open conflicts', data.unresolved],
  ] as const;
  return (
    <section className="analytics stack">
      <div className="opsHero">
        <div>
          <div className="opsLive">
            <ShieldCheck />
            Administration
          </div>
          <h2>Platform overview</h2>
          <p>
            Updated <time dateTime={data.at}>{new Date(data.at).toLocaleString()}</time>
          </p>
        </div>
        <div>
          <strong>{data.openEvents.toLocaleString()}</strong>
          <p>Events open for entry</p>
        </div>
      </div>
      <div className="opsLine">
        <p>Platform totals across all events</p>
        <button className="secondary" disabled={report.isFetching} onClick={() => report.refetch()}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      <div className="opsStats">
        {metrics.map(([label, n]) => (
          <div className="panel" key={label}>
            <span>{label}</span>
            <strong>{n.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <ReportQueue user={me.data.userId} />
      <AccountControls key={me.data.userId} />
      <section className="panel stack">
        <h3>Administrative history</h3>
        <p>
          Latest 20 administrator access and account status changes. Account IDs show the last six
          characters.
        </p>
        {!data.changes.length && <p>No access changes recorded.</p>}
        <ol className="stack">
          {data.changes.map((item, index) => (
            <li className="opsRow" key={index}>
              <div>
                <strong>{actions[item.action]}</strong>
                <p>
                  Account …{item.accountSuffix} ·{' '}
                  {item.actorSuffix ? 'Admin …' + item.actorSuffix : 'Command line'}
                </p>
                {item.reason && <p>{reasons[item.reason]}</p>}
              </div>
              <time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
