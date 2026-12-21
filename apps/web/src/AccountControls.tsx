import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, cache } from './api';

type Target = {
  account: string;
  email: string;
  role: string;
  verified: boolean;
  suspended: boolean;
  admin: boolean;
  version: number;
  gateHeld: boolean;
};
export const reasons = {
  security: 'Account security',
  conduct: 'Conduct policy',
  review: 'Review completed',
};

export function AccountControls() {
  const [target, setTarget] = useState<Target>();
  const update = useMutation({
    networkMode: 'always',
    gcTime: 0,
    mutationFn: (request: { account: string; version: number; action: string; reason: string }) =>
      api<Pick<Target, 'suspended' | 'version'>>('admin/accounts/status', request),
    onSuccess: (result) => {
      setTarget((current) => current && { ...current, ...result });
      void cache.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: () => setTarget(undefined),
  });
  const lookup = useMutation({
    networkMode: 'always',
    gcTime: 0,
    mutationFn: (email: string) => api<Target>('admin/accounts/lookup', { email }),
    onSuccess: setTarget,
  });
  const busy = update.isPending || lookup.isPending;
  const label = target?.suspended ? 'Reactivate account' : 'Suspend account';
  return (
    <section className="panel stack">
      <h3>Account management</h3>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          update.reset();
          setTarget(undefined);
          lookup.mutate(String(new FormData(e.currentTarget).get('email')).trim());
        }}
      >
        <input
          type="email"
          required
          name="email"
          aria-label="Account email"
          placeholder="Exact account email"
          autoComplete="off"
          maxLength={254}
          disabled={busy}
          onChange={() => {
            setTarget(undefined);
            update.reset();
            lookup.reset();
          }}
        />
        <button className="secondary" disabled={busy}>
          Find account
        </button>
      </form>
      {lookup.error && <p role="alert">{lookup.error.message}</p>}
      {update.error && (
        <p role="alert">{update.error.message} Look up the account again before retrying.</p>
      )}
      {target && (
        <>
          <div className="opsRow">
            <div>
              <strong>{target.email}</strong>
              <p>
                {target.role} · {target.verified ? 'Verified' : 'Unverified'}
              </p>
            </div>
            <strong role="status">{target.suspended ? 'Suspended' : 'Active'}</strong>
          </div>
          {target.admin ? (
            <p>Administrator accounts are protected.</p>
          ) : (
            <>
              {!target.suspended && (
                <p>
                  Suspension signs this person out and blocks login and recovery. Existing tickets
                  stay valid. Offline scanners can continue until their rosters expire.
                </p>
              )}
              {target.gateHeld && (
                <p role="alert">
                  This account has an exclusive gate checkout. Suspension can prevent sync and keep
                  that gate locked.
                </p>
              )}
              <form
                className="actions"
                key={target.version}
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = String(new FormData(e.currentTarget).get('reason'));
                  if (confirm(label + ' for ' + target.email + '?'))
                    update.mutate({
                      account: target.account,
                      version: target.version,
                      reason,
                      action: target.suspended ? 'reactivate' : 'suspend',
                    });
                }}
              >
                <select required aria-label="Reason" name="reason" defaultValue="" disabled={busy}>
                  <option disabled value="">
                    Select reason
                  </option>
                  {Object.entries(reasons).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
                <button disabled={busy} className={target.suspended ? 'secondary' : 'danger'}>
                  {label}
                </button>
              </form>
            </>
          )}
        </>
      )}
    </section>
  );
}
