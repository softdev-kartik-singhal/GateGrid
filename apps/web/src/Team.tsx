import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, cache } from './api';
import { Link } from 'react-router';
import { ScanLine } from 'lucide-react';

export type Gate = { id: string; name: string };
type Member = { id: string; gateId: string; email: string; boundUntil?: string };
export function Team({ id }: { id: string }) {
  const path = 'events/' + id + '/team';
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [ticket, setTicket] = useState('');
  const { data, error } = useQuery({
    queryKey: ['team', id],
    queryFn: () => api<{ policy: string; gates: Gate[]; members: Member[] }>(path),
  });
  const change = useMutation({
    mutationFn: (input: Record<string, string>) => api(path, input),
    onSuccess: async (_, input) => {
      if (input.action === 'add') setName('');
      if (input.action === 'assign') setEmail('');
      if (input.action === 'revoke') setTicket('');
      await cache.invalidateQueries();
    },
  });
  if (!data) return <p>{error?.message ?? 'Loading team…'}</p>;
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
          </span>
        ))}
      </div>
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
      <strong>Offline entry</strong>
      <p>
        Provisional scans can admit a copied or recently revoked ticket. Prepared devices can keep
        scanning for up to 15 minutes after access changes. Pending scans stay on this device until
        sync is implemented.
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
      <strong>Volunteers</strong>
      <p>
        Assign an existing verified account. Assigning again releases the previous scanner session.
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
          <span>{data.gates.find((g) => g.id === m.gateId)?.name}</span>
          {m.boundUntil && new Date(m.boundUntil) > new Date() && (
            <small>Session bound until {new Date(m.boundUntil).toLocaleTimeString()}</small>
          )}
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm('Remove this volunteer’s scanning access?'))
                change.mutate({ action: 'remove', membership: m.id });
            }}
          >
            Remove access
          </button>
        </div>
      ))}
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
