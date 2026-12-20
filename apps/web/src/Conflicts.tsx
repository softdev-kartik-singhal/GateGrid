import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, cache } from './api';

type Item = {
  scanId: string;
  decision: string;
  receivedAt: string;
  reviewedAt: string | null;
  gate: string;
  canonical: string | null;
  canonicalGate: string | null;
};
type Report = { confirmed: number; observed: number; total: number; open: number; items: Item[] };
export function Conflicts({ id }: { id: string }) {
  const [open, toggle] = useState(false);
  const [page, go] = useState(1);
  const path = 'events/' + id + '/conflicts';
  const key = ['conflicts', id];
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: [...key, page],
    enabled: open,
    queryFn: () => api<Report>(path + '?page=' + page),
  });
  const review = useMutation({
    mutationFn: (scanId: string) => api(path + '/review', { scanId }),
    onSuccess: async () => {
      go(1);
      await cache.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <>
      <button className="textlink teamToggle" aria-expanded={open} onClick={() => toggle(!open)}>
        Conflict review {open ? '−' : '+'}
      </button>
      {open && (
        <section className="stack reviewPanel" aria-label="Conflict review">
          <div className="actions">
            <strong>Offline reconciliation</strong>
            <button className="secondary" disabled={isFetching} onClick={() => void refetch()}>
              Refresh report
            </button>
          </div>
          {error && <p role="alert">{error.message}</p>}
          {!data && !error && <p>Loading report…</p>}
          {data && (
            <>
              <b>
                {data.confirmed} confirmed · {data.observed} observations · {data.total} conflicts ·{' '}
                {data.open} open
              </b>
              <p>
                Counts include online scans. Reviewing a conflict preserves the server decision and
                attendance total.
              </p>
              {data.total === 0 && <p>No conflicts received.</p>}
              {data.items.map((item) => (
                <div key={item.scanId} className="stack reviewRow">
                  <strong>
                    {item.decision.replaceAll('_', ' ')} · {item.gate}
                  </strong>
                  <small>
                    Received {new Date(item.receivedAt).toLocaleString()} · Scan{' '}
                    {item.scanId.slice(0, 8)}
                  </small>
                  <span>
                    {item.canonical
                      ? 'Confirmed scan ' + item.canonical.slice(0, 8) + ' at ' + item.canonicalGate
                      : 'No confirmed admission linked'}
                  </span>
                  {item.reviewedAt ? (
                    <small>Reviewed {new Date(item.reviewedAt).toLocaleString()}</small>
                  ) : (
                    <button
                      className="secondary"
                      disabled={review.isPending}
                      onClick={() => review.mutate(item.scanId)}
                    >
                      Mark reviewed
                    </button>
                  )}
                </div>
              ))}
              {review.error && <p role="alert">{review.error.message}</p>}
              <div className="actions">
                {page > 1 && <button onClick={() => go(page - 1)}>Previous conflicts</button>}
                {page * 20 < data.total && (
                  <button onClick={() => go(page + 1)}>More conflicts</button>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
