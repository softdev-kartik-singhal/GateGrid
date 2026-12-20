import { useForm } from 'react-hook-form';
import { useState, useRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { api, categories, cache, date, useMe, type Listing, type EventInfo } from './api';

type Fields = {
  name: string;
  description: string;
  capacity: number;
  category: string;
  venue: string;
  opensAt: string;
  closesAt: string;
};
function Create({ done }: { done: () => void }) {
  const { register, handleSubmit } = useForm<Fields>();
  const last = useRef({ payload: '', key: '' });
  const action = useMutation({
    mutationFn: async (fields: Fields) => {
      const opensAt = new Date(fields.opensAt).toISOString(),
        closesAt = new Date(fields.closesAt).toISOString();
      if (opensAt >= closesAt || +new Date(closesAt) <= Date.now())
        throw new Error('End time must be in the future and after the start.');
      const body = { ...fields, opensAt, closesAt };
      const payload = JSON.stringify(body);
      if (last.current.payload !== payload) last.current = { payload, key: crypto.randomUUID() };
      return api('events', body, last.current.key);
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['events'] });
      done();
    },
  });
  return (
    <form className="panel narrow" onSubmit={handleSubmit((v) => action.mutate(v))}>
      <h2>Create event</h2>
      <label>
        Event name
        <input required maxLength={120} {...register('name')} />
      </label>
      <label>
        Venue
        <input required maxLength={160} {...register('venue')} />
      </label>
      <label>
        Category
        <select {...register('category')}>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Description
        <textarea maxLength={2000} {...register('description')} />
      </label>
      <label>
        Capacity
        <input
          type="number"
          required
          min={1}
          max={1000000}
          {...register('capacity', { valueAsNumber: true })}
        />
      </label>
      <p>Times in {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      <label>
        Starts
        <input type="datetime-local" required {...register('opensAt')} />
      </label>
      <label>
        Ends
        <input type="datetime-local" required {...register('closesAt')} />
      </label>
      {action.error && <p role="alert">{action.error.message}</p>}
      <button className="btn" disabled={action.isPending}>
        Publish event
      </button>
      <button type="button" onClick={done}>
        Cancel
      </button>
    </form>
  );
}
function Metrics({ event: e }: { event: EventInfo }) {
  const summary = useQuery({
    queryKey: ['events', 'summary', e._id],
    queryFn: () =>
      api<{ confirmed: number; registered: number; remaining: number }>(
        'events/' + e._id + '/summary',
      ),
  });
  return (
    <article className="panel stack">
      <Link className="textlink" to={'/events/' + e._id}>
        {e.name} ↗
      </Link>
      <p>
        {date(e.opensAt)} · {e.venue}
      </p>
      {summary.data ? (
        <b>
          {summary.data.registered} registered · {summary.data.remaining} seats left ·{' '}
          {summary.data.confirmed} checked in
        </b>
      ) : (
        <p>{summary.error?.message ?? 'Loading counts…'}</p>
      )}
    </article>
  );
}
export function Organise() {
  const me = useMe();
  const [creating, set] = useState(false),
    [page, go] = useState(1);
  const events = useQuery({
    queryKey: ['events', 'owned', me.data?.userId, page],
    queryFn: () => api<Listing>('events/owned?page=' + page),
    enabled: me.data?.role === 'organiser',
  });
  if (me.isLoading) return <p>Loading…</p>;
  if (!me.data) return <Navigate to="/login?next=/organise" replace />;
  if (me.data.role !== 'organiser') return <p>An organiser account is required.</p>;
  if (creating) return <Create done={() => set(false)} />;
  return (
    <>
      <div className="sectionHead">
        <h2>My events</h2>
        <button className="btn" onClick={() => set(true)}>
          Create event
        </button>
      </div>
      {events.error && <p role="alert">{events.error.message}</p>}
      {events.isLoading && <p>Loading events…</p>}
      {events.data?.items.length === 0 && (
        <p>Create your first public event to open registration.</p>
      )}
      {events.data?.items.map((e) => (
        <Metrics key={e._id} event={e} />
      ))}
      {page > 1 && (
        <button className="btn" onClick={() => go(page - 1)}>
          Previous
        </button>
      )}
      {events.data?.more && (
        <button className="btn" onClick={() => go(page + 1)}>
          Next
        </button>
      )}
    </>
  );
}
