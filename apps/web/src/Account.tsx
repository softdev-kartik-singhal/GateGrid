import { EventReport } from './EventReport';
import { Pass } from './Pass';
import { VerifyPrompt } from './Recovery';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, cache, date, time, useMe, useTickets, type User, type EventInfo } from './api';
import { Poster } from './Art';

export function Auth({ signup = false }: { signup?: boolean }) {
  const [params] = useSearchParams();
  const next = params.get('next') ?? '';
  const destination = /^\/(events\/[a-f0-9]{24}|tickets|scanner|organise|admin)$/.test(next)
    ? next
    : '/';
  const navigate = useNavigate();
  const { register, handleSubmit } = useForm<{ email: string; password: string }>();
  const action = useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      if (signup) await api('auth/register', input);
      return api<User>('auth/login', input);
    },
    onSuccess: (user) => {
      cache.removeQueries({ queryKey: ['admin'] });
      cache.removeQueries({ queryKey: ['tickets'] });
      cache.setQueryData(['me'], user);
      navigate(next ? destination : user.role === 'organiser' ? '/organise' : '/tickets', {
        replace: true,
      });
    },
  });
  return (
    <form className="panel narrow" onSubmit={handleSubmit((input) => action.mutate(input))}>
      <h2>{signup ? 'Create an account' : 'Welcome back'}</h2>
      <p>
        {signup
          ? 'Register for events and keep your tickets together.'
          : 'Sign in to GateGrid to continue.'}
      </p>
      <label>
        Email address
        <input required type="email" autoComplete="email" {...register('email')} />
      </label>
      <label>
        Password
        <input
          required
          minLength={15}
          maxLength={128}
          autoComplete={signup ? 'new-password' : 'current-password'}
          type="password"
          {...register('password')}
        />
      </label>
      <small>Use 15–128 characters.</small>
      {!signup && (
        <Link className="textlink" to="/forgot">
          Forgot password?
        </Link>
      )}
      {action.error && <p role="alert">{action.error.message}</p>}
      <button className="btn" disabled={action.isPending}>
        {action.isPending ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
      </button>
      <Link
        className="textlink"
        to={(signup ? '/login' : '/signup') + '?next=' + encodeURIComponent(destination)}
      >
        {signup ? 'Already registered? Sign in' : 'New to GateGrid? Create an account'}
      </Link>
    </form>
  );
}

export function Details() {
  const { id } = useParams();
  const { data: user } = useMe();
  const tickets = useTickets();
  const [key] = useState(() => crypto.randomUUID());
  const detail = useQuery({
    queryKey: ['events', id, user?.userId, user?.verified],
    queryFn: () => api<EventInfo>('events/' + id),
  });
  const navigate = useNavigate();
  const action = useMutation({
    mutationFn: () => api('events/' + id + '/registrations', {}, key),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['tickets'] });
      navigate('/tickets');
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ['events'] }),
  });
  const e = detail.data;
  if (!e)
    return (
      <section className="panel stack">
        {detail.error ? (
          <>
            <p>Event unavailable. Private events require a verified invitation.</p>
            {!user ? (
              <Link className="textlink" to={'/login?next=/events/' + id}>
                Sign in
              </Link>
            ) : (
              !user.verified && <VerifyPrompt />
            )}
          </>
        ) : (
          <p>Loading event…</p>
        )}
      </section>
    );
  const booked = tickets.data?.some((t) => t.event._id === id);
  const closed = new Date(e.closesAt) <= new Date();
  return (
    <>
      <Link className="textlink" to="/">
        ← Explore events
      </Link>
      <div className="panel detail">
        <Poster event={e} />
        <div className="stack">
          <small>
            {e.category} {e.sample && ' · Demo event'}
          </small>
          <h2>{e.name}</h2>
          <p>{e.description}</p>
          <b>
            {date(e.opensAt)} · {time(e.opensAt)}
          </b>
          <p>{e.venue}</p>
          <p>
            Registration closes {date(e.closesAt)} at {time(e.closesAt)} · {e.remaining} seats left
          </p>
          {e.state === 'cancelled' ? (
            <b role="status">Event cancelled</b>
          ) : e.state === 'draft' ? (
            <b>Draft</b>
          ) : booked ? (
            <Link className="btn" to="/tickets">
              View my ticket
            </Link>
          ) : closed ? (
            <strong>Registration closed</strong>
          ) : !e.remaining ? (
            user ? (
              <Waiting event={e._id} user={user.userId} />
            ) : (
              <Link className="btn" to={'/login?next=/events/' + id}>
                Sign in to join waitlist
              </Link>
            )
          ) : user ? (
            <button
              className="btn"
              disabled={action.isPending || tickets.isLoading}
              onClick={() => action.mutate()}
            >
              {action.isPending ? 'Reserving…' : 'Reserve free ticket'}
            </button>
          ) : (
            <Link className="btn" to={'/login?next=/events/' + id}>
              Sign in to register
            </Link>
          )}
          {action.error && <p role="alert">{action.error.message}</p>}
          {user && e.canReport && (
            <EventReport
              key={user.userId + '-' + e.revision}
              event={e._id}
              revision={e.revision ?? 0}
            />
          )}
        </div>
      </div>
    </>
  );
}

export function Tickets() {
  const me = useMe(),
    tickets = useTickets();
  if (me.isLoading) return <p>Loading…</p>;
  if (!me.data) return <Navigate to="/login?next=/tickets" replace />;
  return (
    <>
      <h2>My tickets</h2>
      <PromotionAlerts user={me.data.userId} />
      <Waiting user={me.data.userId} />
      {!me.data.verified && <VerifyPrompt />}
      {tickets.isLoading && <p>Loading tickets…</p>}
      {tickets.error && <p role="alert">{tickets.error.message}</p>}
      {tickets.data?.length === 0 && (
        <div className="panel stack">
          <h3>No tickets yet</h3>
          <Link className="btn" to="/">
            Explore events
          </Link>
        </div>
      )}
      {tickets.data?.map((ticket) => (
        <Pass key={ticket.ticketId} ticket={ticket} />
      ))}
    </>
  );
}

type Entry = { id: string; event: string; name: string; position: number; expiresAt: string };
function Waiting({ user, event }: { user: string; event?: string }) {
  const list = useQuery({
    queryKey: ['waiting', user],
    queryFn: () => api<Entry[]>('events/waitlist'),
  });
  const change = useMutation({
    mutationFn: ({ target, id }: { target: string; id?: string }) =>
      api('events/' + target + '/waitlist', id ? { action: 'leave', id } : { action: 'join' }),
    onSettled: async () => {
      await Promise.all(
        ['waiting', 'tickets', 'events'].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  if (list.isLoading) return <p>Checking waitlist…</p>;
  if (list.error)
    return (
      <p role="alert">
        Could not load your waitlist. <button onClick={() => list.refetch()}>Retry</button>
      </p>
    );
  const rows = list.data?.filter((row) => !event || row.event === event) ?? [];
  return (
    <>
      {event && !rows.length && (
        <div className="stack">
          <b>Sold out</b>
          <p>
            If capacity increases, tickets go to the first people in line automatically. Check My
            tickets for updates.
          </p>
          <button
            className="btn"
            disabled={change.isPending}
            onClick={() => change.mutate({ target: event })}
          >
            Join waitlist
          </button>
        </div>
      )}
      {rows.map((row) => (
        <div className="panel stack" key={row.id}>
          <strong role="status">Waitlist position #{row.position}</strong>
          {!event && (
            <Link className="textlink" to={'/events/' + row.event}>
              {row.name}
            </Link>
          )}
          <p>
            No seat reserved. The waitlist closes {date(row.expiresAt)} at {time(row.expiresAt)}.
          </p>
          <div className="actions">
            <button
              className="secondary"
              disabled={change.isPending}
              onClick={() => cache.invalidateQueries()}
            >
              Refresh status
            </button>
            <button
              className="danger"
              disabled={change.isPending}
              onClick={() => change.mutate({ target: row.event, id: row.id })}
            >
              Leave waitlist
            </button>
          </div>
        </div>
      ))}
      {change.error && <p role="alert">{change.error.message}</p>}
    </>
  );
}

function PromotionAlerts({ user }: { user: string }) {
  const key = ['notifications', user];
  const alerts = useQuery({
    queryKey: key,
    queryFn: async () => {
      const rows = await api<{ id: string; name: string }[]>('notifications');
      const previous = cache.getQueryData<{ id: string }[]>(key);
      if (rows.some((row) => !previous?.some((old) => old.id === row.id))) {
        void cache.invalidateQueries({ queryKey: ['tickets', user] });
        void cache.invalidateQueries({ queryKey: ['waiting', user] });
      }
      return rows;
    },
    refetchInterval: 30000,
  });
  const dismiss = useMutation({
    mutationFn: (id: string) => api('notifications/' + id + '/read', {}),
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  });
  return (
    <>
      {alerts.data?.map((row) => (
        <section className="panel stack" key={row.id}>
          <strong role="status">You moved off the waitlist for {row.name}.</strong>
          <p>Your ticket was issued. Check its current status below.</p>
          <button
            className="secondary"
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate(row.id)}
          >
            Mark as read
          </button>
        </section>
      ))}
      {(alerts.error || dismiss.error) && (
        <p role="alert">Could not update notifications. Refresh to retry.</p>
      )}
    </>
  );
}
