import { Analytics } from './Analytics';
import { Conflicts } from './Conflicts';
import { Team } from './Team';
import { useForm } from 'react-hook-form';
import { useState, useRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Pencil, Plus, Copy, CalendarX2 } from 'lucide-react';
import { api, categories, cache, date, useMe, type Listing, type EventInfo } from './api';

type Fields = {
  name: string;
  description: string;
  capacity: number;
  category: string;
  venue: string;
  opensAt: string;
  closesAt: string;
  visibility: string;
  invitations: string;
};
function local(value: string) {
  const d = new Date(value);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function Editor({ event: e, done }: { event: EventInfo | null; done: () => void }) {
  const { register, watch, handleSubmit } = useForm<Fields>({
    defaultValues: e
      ? {
          name: e.name,
          description: e.description,
          capacity: e.capacity,
          category: e.category,
          venue: e.venue,
          opensAt: local(e.opensAt),
          closesAt: local(e.closesAt),
          visibility: e.visibility ?? 'public',
          invitations: e.invitations?.join(', ') ?? '',
        }
      : { visibility: 'public' },
  });
  const last = useRef({ payload: '', key: '' });
  const locked = e && e.capacity > e.remaining;
  const draft = !e || e.state === 'draft';
  const action = useMutation({
    mutationFn: async ({ fields, state }: { fields: Fields; state: string }) => {
      const serialize = (k: 'opensAt' | 'closesAt') =>
        e && fields[k] === local(e[k]) ? e[k] : new Date(fields[k]).toISOString();
      const opensAt = serialize('opensAt'),
        closesAt = serialize('closesAt');
      if (opensAt >= closesAt || +new Date(closesAt) <= Date.now())
        throw new Error('End time must be in the future and after the start.');
      const invitations =
        fields.visibility === 'private'
          ? (fields.invitations ?? '')
              .split(/[,\n]/)
              .map((x) => x.trim())
              .filter(Boolean)
          : [];
      const body = { ...fields, invitations, opensAt, closesAt, state };
      if (e)
        return api('events/' + e._id + '/change', {
          action: 'save',
          revision: e.revision ?? 0,
          event: body,
        });
      const payload = JSON.stringify(body);
      if (last.current.payload !== payload) last.current = { payload, key: crypto.randomUUID() };
      return api('events', body, last.current.key);
    },
    onSuccess: async () => {
      await cache.invalidateQueries();
      done();
    },
  });
  return (
    <form
      className="panel narrow"
      onSubmit={handleSubmit((fields, ev) =>
        action.mutate({
          fields,
          state: (ev?.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'published',
        }),
      )}
    >
      <h2>{e ? 'Edit event' : 'Create event'}</h2>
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
          min={e ? Math.max(1, e.capacity - e.remaining) : 1}
          max={1000000}
          {...register('capacity', { valueAsNumber: true })}
        />
      </label>
      <p>Times in {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      {locked && <p>Tickets issued. Dates and visibility are locked.</p>}
      <label>
        Starts
        <input type="datetime-local" required readOnly={!!locked} {...register('opensAt')} />
      </label>
      <label>
        Ends
        <input type="datetime-local" required readOnly={!!locked} {...register('closesAt')} />
      </label>
      <label>
        Visibility
        <select {...register('visibility')}>
          {['public', 'private'].map((v) => (
            <option key={v} disabled={!!locked && v !== (e?.visibility ?? 'public')} value={v}>
              {v === 'public' ? 'Public' : 'Private · invitation only'}
            </option>
          ))}
        </select>
      </label>
      {watch('visibility') === 'private' && (
        <>
          <label>
            Invited emails
            <textarea placeholder="alex@example.test" {...register('invitations')} />
          </label>
          <p>
            Separate up to 50 addresses with commas. Share the event link yourself. Each guest must
            verify their email.
          </p>
        </>
      )}
      {locked && <p>Adding seats automatically issues tickets in waitlist order.</p>}
      {action.error && <p role="alert">{action.error.message}</p>}
      <div className="actions">
        <button className="btn" value="published" disabled={action.isPending}>
          {draft ? 'Publish event' : 'Save changes'}
        </button>
        {draft && (
          <button className="secondary" value="draft" disabled={action.isPending}>
            Save draft
          </button>
        )}
        <button type="button" onClick={done}>
          Discard
        </button>
      </div>
    </form>
  );
}
function Metrics({ event: e, edit }: { event: EventInfo; edit: () => void }) {
  const [team, openTeam] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [copy, setCopy] = useState('Copy link');
  const summary = useQuery({
    queryKey: ['events', 'summary', e._id],
    queryFn: () =>
      api<{ confirmed: number; waiting: number; registered: number; remaining: number }>(
        'events/' + e._id + '/summary',
      ),
  });
  const cancel = useMutation({
    mutationFn: () =>
      api('events/' + e._id + '/change', { action: 'cancel', revision: e.revision ?? 0 }),
    onSuccess: async () => {
      dialog.current?.close();
      await cache.invalidateQueries();
    },
  });
  const url = '/events/' + e._id;
  return (
    <article className="panel stack">
      <small>
        {e.state ?? 'published'} · {e.visibility ?? 'public'}
      </small>
      {e.state === 'draft' ? (
        <h3>{e.name}</h3>
      ) : (
        <Link className="textlink" to={url}>
          {e.name} ↗
        </Link>
      )}
      <p>
        {date(e.opensAt)} · {e.venue}
      </p>
      {e.state !== 'draft' && (
        <Link className="textlink" to={'/organise?live=' + e._id}>
          Live dashboard ↗
        </Link>
      )}
      {summary.data ? (
        <b>
          {summary.data.registered} registered · {summary.data.remaining} seats left ·{' '}
          {summary.data.confirmed} checked in · {summary.data.waiting} waiting
        </b>
      ) : (
        <p>{summary.error?.message ?? 'Loading counts…'}</p>
      )}
      {e.state !== 'cancelled' && (
        <div className="actions">
          <button className="secondary" onClick={edit}>
            <Pencil />
            Edit event
          </button>
          {e.state !== 'draft' && (
            <button
              className="secondary"
              onClick={() =>
                navigator.clipboard.writeText(location.origin + url).then(
                  () => setCopy('Copied'),
                  () => setCopy('Copy from address bar'),
                )
              }
            >
              <Copy />
              {copy}
            </button>
          )}
          <button className="danger" onClick={() => dialog.current?.showModal()}>
            <CalendarX2 />
            Cancel event
          </button>
        </div>
      )}
      {e.state !== 'cancelled' && e.state !== 'draft' && (
        <>
          <button
            className="textlink teamToggle"
            aria-expanded={team}
            onClick={() => openTeam(!team)}
          >
            Gates & volunteers {team ? '−' : '+'}
          </button>
          {team && <Team id={e._id} />}
        </>
      )}
      {e.state !== 'draft' && <Conflicts id={e._id} />}
      <dialog ref={dialog} className="panel" aria-label="Cancel event">
        <div className="stack">
          <h3>Cancel {e.name}?</h3>
          <p>
            This permanently closes registration and cancels unused tickets. Existing check-ins stay
            recorded.
          </p>
          {cancel.error && <p role="alert">{cancel.error.message}</p>}
          <div className="actions">
            <button className="secondary" onClick={() => dialog.current?.close()}>
              Keep event
            </button>
            <button className="danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              Confirm cancellation
            </button>
          </div>
        </div>
      </dialog>
    </article>
  );
}
export function Organise() {
  const me = useMe();
  const [params] = useSearchParams();
  const requested = params.get('live') ?? '';
  const live = /^[0-9a-f]{24}$/.test(requested) ? requested : null;
  const [editing, set] = useState<EventInfo | null | false>(false),
    [page, go] = useState(1);
  const events = useQuery({
    queryKey: ['events', 'owned', me.data?.userId, page],
    queryFn: () => api<Listing>('events/owned?page=' + page),
    enabled: me.data?.role === 'organiser' && !live,
  });
  if (me.isLoading) return <p>Loading…</p>;
  if (!me.data) return <Navigate to="/login?next=/organise" replace />;
  if (me.data.role !== 'organiser') return <p>An organiser account is required.</p>;
  if (live) return <Analytics key={live} id={live} />;
  if (editing !== false) return <Editor event={editing} done={() => set(false)} />;
  return (
    <>
      <div className="sectionHead">
        <h2>My events</h2>
        <button className="btn" onClick={() => set(null)}>
          <Plus />
          Create event
        </button>
      </div>
      {events.error && <p role="alert">{events.error.message}</p>}
      {events.isLoading && <p>Loading events…</p>}
      {events.data?.items.length === 0 && <p>Create your first event to open registration.</p>}
      {events.data?.items.map((e) => (
        <Metrics
          key={e._id}
          event={e}
          edit={() => {
            set(e);
            window.scrollTo(0, 0);
          }}
        />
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
