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
  const destination = /^\/(events\/[a-f0-9]{24}|tickets|organise)$/.test(next) ? next : '/';
  const navigate = useNavigate();
  const { register, handleSubmit } = useForm<{ email: string; password: string }>();
  const action = useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      if (signup) await api('auth/register', input);
      return api<User>('auth/login', input);
    },
    onSuccess: (user) => {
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
          ) : closed || !e.remaining ? (
            <strong>{closed ? 'Registration closed' : 'Sold out'}</strong>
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
      {tickets.data?.map(({ event: e, ticketId, status, validUntil }) => (
        <article key={ticketId} className="panel stack">
          <small>
            {e.state === 'cancelled' ? 'Event cancelled · ' : ''}
            {status === 'active' && new Date(validUntil) <= new Date()
              ? 'Expired'
              : status.replace('_', ' ')}{' '}
            · General admission
          </small>
          <Link to={'/events/' + e._id}>
            <h3>{e.name}</h3>
          </Link>
          <p>
            {date(e.opensAt)} · {time(e.opensAt)} · {e.venue}
          </p>
          <p>Ticket ID</p>
          <code>{ticketId}</code>
        </article>
      ))}
    </>
  );
}
