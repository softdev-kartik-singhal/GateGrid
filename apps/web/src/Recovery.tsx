import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, cache } from './api';

export function VerifyPrompt() {
  const send = useMutation({ mutationFn: () => api('auth/verification', {}) });
  return (
    <section className="verification">
      <b>Verify your email for private events</b>
      {send.isSuccess ? (
        <p role="status">
          Open the verification link in the local test mailbox (.local/mail) within 15 minutes.
        </p>
      ) : (
        <button className="textlink" disabled={send.isPending} onClick={() => send.mutate()}>
          Send verification link
        </button>
      )}
      {send.error && <p role="alert">{send.error.message}</p>}
    </section>
  );
}

export function Recovery({ mode }: { mode: 'forgot' | 'verify' | 'reset' }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [value, set] = useState('');
  const request = mode === 'forgot';
  const action = useMutation({
    mutationFn: async () => {
      await api(
        'auth/' + mode,
        request ? { email: value } : mode === 'reset' ? { token, password: value } : { token },
      );
      if (!request) {
        window.history.replaceState(null, '', window.location.pathname);
        if (mode === 'reset') cache.clear();
        else await cache.invalidateQueries();
      }
    },
  });
  const title = {
    forgot: 'Forgot password?',
    verify: 'Verify email',
    reset: 'Choose a new password',
  }[mode];
  return (
    <form
      className="panel narrow"
      onSubmit={(e) => {
        e.preventDefault();
        action.mutate();
      }}
    >
      <h2>{title}</h2>
      {action.isSuccess ? (
        <p role="status">
          {request
            ? 'If the account exists, a link is in the local test mailbox (.local/mail). It expires in 15 minutes.'
            : mode === 'verify'
              ? 'Email verified. Reopen your invitation to book a seat.'
              : 'Password updated. Sign in again on all devices.'}
        </p>
      ) : (
        <>
          {request ? (
            <label>
              Email address
              <input
                type="email"
                required
                autoComplete="email"
                value={value}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          ) : mode === 'reset' ? (
            <label>
              New password (15–128 characters)
              <input
                type="password"
                required
                minLength={15}
                maxLength={128}
                autoComplete="new-password"
                value={value}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          ) : (
            <p>Confirm only if you requested this verification for your GateGrid account.</p>
          )}
          {!request && !token ? (
            <p role="alert">Open the complete link from your email.</p>
          ) : (
            <button disabled={action.isPending} className="btn">
              {request ? 'Send reset link' : mode === 'reset' ? 'Update password' : 'Confirm email'}
            </button>
          )}
          {action.error && <p role="alert">{action.error.message}</p>}
        </>
      )}
      <Link className="textlink" to={mode === 'verify' ? '/tickets' : '/login'}>
        {mode === 'verify' ? 'My tickets' : 'Back to sign in'}
      </Link>
    </form>
  );
}
