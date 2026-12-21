import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, cache } from './api';
import { Link } from 'react-router';
import { ScanLine } from 'lucide-react';

export type Gate = { id: string; name: string };
type Change = {
  sequence: number;
  action: 'assign' | 'reassign' | 'remove';
  volunteer: string;
  from?: string;
  to?: string;
  at: string;
};
type Member = {
  revision: number;
  userId?: string;
  id: string;
  gateId: string;
  email: string;
  boundUntil?: string;
};
export function Team({ id }: { id: string }) {
  const path = 'events/' + id + '/team';
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [ticket, setTicket] = useState('');
  const { data, error } = useQuery({
    queryKey: ['team', id],
    queryFn: () =>
      api<{
        checkedOut: string[];
        policy: string;
        gates: Gate[];
        members: Member[];
        history: Change[];
      }>(path),
  });
  const change = useMutation({
    mutationFn: (input: Record<string, string | number>) => api(path, input),
    onError: () => cache.invalidateQueries({ queryKey: ['team', id] }),
    onSuccess: async (_, input) => {
      if (input.action === 'add') setName('');
      if (input.action === 'assign') setEmail('');
      if (input.action === 'revoke') setTicket('');
      await cache.invalidateQueries();
    },
  });
  if (!data) return <p>{error?.message ?? 'Loading team…'}</p>;
  const gateName = (key: string | undefined) =>
    data.gates.find((g) => g.id === key)?.name ?? 'Unknown gate';
  const exclusive = data.policy === 'exclusive';
  const busy = change.isPending;
  return (
    <div className="crew stack">
      <div className="actions">
        <strong>Entry gates</strong>
        <Link className="textlink" to={'/scanner?event=' + id}>
          <ScanLine /> Open scanner
        </Link>
      </div>
      <div className="actions">
        {data.gates.map((g) => (
          <span className="gateTag" key={g.id}>
            {g.name}
            {data.checkedOut.includes(g.id) ? ' · Checked out' : ''}
          </span>
        ))}
      </div>
      {!exclusive && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change.mutate({ action: 'add', name });
          }}
        >
          <input
            required
            aria-label="Gate name"
            placeholder="New gate name"
            value={name}
            maxLength={48}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={busy} className="btn">
            Add gate
          </button>
        </form>
      )}
      <strong>Offline entry</strong>
      {exclusive ? (
        <p>
          Exclusive entry · Tickets are assigned to fixed gates. One device can check out each gate.
          Sync and release it on that device before switching scanners or moving a volunteer. A lost
          device can close the gate.
        </p>
      ) : (
        <>
          <p>
            Provisional scans can admit a copied or recently revoked ticket. Prepared devices can
            keep scanning for up to 15 minutes after access changes. Keep browser data until all
            pending scans have synced.
          </p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              change.mutate({
                action: 'policy',
                policy: data.policy === 'provisional' ? 'online_only' : 'provisional',
              })
            }
          >
            {data.policy === 'provisional' ? 'Require online entry' : 'Enable provisional entry'}
          </button>
          <p>
            Before the first booking, add all gates, then choose exclusive entry to route each
            ticket to one gate. The layout and policy become permanent. An offline checkout blocks
            all other scanners at that gate until released.
          </p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  'Permanently fix this gate layout and require each ticket to use its assigned entrance?',
                )
              )
                change.mutate({ action: 'policy', policy: 'exclusive' });
            }}
          >
            Enable exclusive entry
          </button>
        </>
      )}
      <strong>Volunteers</strong>
      <p>
        Assign an existing verified account. Before reassigning, stop the old scanner, sync pending
        scans and sign out. Reassignment releases its session binding. The next eligible session can
        claim the gate for this account.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate({
            action: 'assign',
            email,
            gateId: String(new FormData(e.currentTarget).get('gate')),
          });
        }}
      >
        <input
          required
          aria-label="Volunteer email"
          type="email"
          placeholder="Volunteer email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <select name="gate" aria-label="Assigned gate">
          {data.gates.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <button disabled={busy} className="btn">
          Assign volunteer
        </button>
      </form>
      {data.members.map((m) => (
        <div className="actions" key={m.id}>
          <b>{m.email}</b>
          {m.userId && <small>Account …{m.userId.slice(-6)}</small>}
          <span>{data.gates.find((g) => g.id === m.gateId)?.name}</span>
          {m.boundUntil && new Date(m.boundUntil) > new Date() && (
            <small>Session bound until {new Date(m.boundUntil).toLocaleTimeString()}</small>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const gateId = String(new FormData(e.currentTarget).get('target'));
              if (
                confirm(
                  'Release the session binding and assign this volunteer to ' +
                    gateName(gateId) +
                    '? Offline rosters can remain active for up to 15 minutes.',
                )
              )
                change.mutate({
                  action: 'reassign',
                  membership: m.id,
                  revision: m.revision,
                  gateId,
                });
            }}
          >
            <select
              key={m.revision}
              name="target"
              aria-label={'New gate for ' + m.email}
              defaultValue={m.gateId}
            >
              {data.gates.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <button className="secondary" disabled={busy}>
              Reassign
            </button>
          </form>
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm('Remove this volunteer’s scanning access?'))
                change.mutate({ action: 'remove', membership: m.id, revision: m.revision });
            }}
          >
            Remove access
          </button>
        </div>
      ))}
      <details>
        <summary>Access history</summary>
        <p>Latest 20 volunteer changes, newest first.</p>
        {!data.history.length && <p>No recorded changes yet.</p>}
        <ol className="stack">
          {data.history.map((item) => (
            <li key={item.sequence}>
              <strong>
                {item.action === 'assign'
                  ? 'Assigned to ' + gateName(item.to)
                  : item.action === 'remove'
                    ? 'Removed from ' + gateName(item.from)
                    : 'Reassigned from ' + gateName(item.from) + ' to ' + gateName(item.to)}
              </strong>
              <div>
                Account …{item.volunteer.slice(-6)} ·{' '}
                <time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
              </div>
            </li>
          ))}
        </ol>
      </details>
      <details>
        <summary>Revoke a ticket</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm('Permanently revoke this active ticket? The seat stays reserved.'))
              change.mutate({ action: 'revoke', ticketId: ticket.trim() });
          }}
        >
          <input
            aria-label="Revoke ticket ID"
            placeholder="Ticket ID"
            required
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
          />
          <button disabled={busy} className="danger">
            Revoke ticket
          </button>
        </form>
      </details>
      {change.error && <p role="alert">{change.error.message}</p>}
      {change.isSuccess && (
        <p role="status">
          {change.variables.action === 'revoke' ? 'Ticket revoked.' : 'Team updated.'}
        </p>
      )}
    </div>
  );
}
