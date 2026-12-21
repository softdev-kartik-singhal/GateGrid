import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { api, cache } from './api';
import { categories } from './EventReport';

type Report = {
  id: string;
  name: string;
  category: keyof typeof categories;
  details: string;
  submitted: string;
  canReview: boolean;
  decision: 'pending' | 'dismiss' | 'cancel';
  reviewerSuffix?: string;
  rationale?: string;
  reviewed?: string;
  reportedRevision: number;
  reviewedRevision?: number;
  listing: {
    name: string;
    description: string;
    venue: string;
    state: string;
    revision: number;
    opensAt: string;
  };
};

function Review({ item }: { item: Report }) {
  const { listing } = item;
  const review = useMutation({
    gcTime: 0,
    networkMode: 'always',
    mutationFn: (input: { decision: string; rationale: string }) =>
      api('admin/reports/review', { ...input, id: item.id, revision: listing.revision }),
    onSuccess: async () => {
      for (const key of ['admin', 'events', 'tickets', 'waiting', 'scanner'])
        void cache.invalidateQueries({ queryKey: [key] });
    },
  });
  return (
    <li className="stack opsRow reportCase">
      <div>
        <small>
          {categories[item.category]} · {new Date(item.submitted).toLocaleString()}
        </small>
        <h3>{item.name}</h3>
      </div>
      <p>{item.details}</p>
      {item.decision === 'pending' ? (
        <>
          <div>
            <strong>Current listing · {listing.state}</strong>
            <p>
              {listing.name} · {listing.venue} · {new Date(listing.opensAt).toLocaleString()}
            </p>
            <p>{listing.description}</p>
          </div>
          {listing.revision !== item.reportedRevision && (
            <p role="status">
              The listing changed after this report. Review the current details before deciding.
            </p>
          )}
          {item.canReview ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const decision = String(form.get('decision'));
                if (
                  decision === 'cancel' &&
                  !confirm(
                    'Permanently cancel ' +
                      listing.name +
                      '? This cancels unused tickets and clears the waitlist. Disconnected scanners may still admit.',
                  )
                )
                  return;
                review.mutate({ decision, rationale: String(form.get('rationale')) });
              }}
            >
              <label>
                Review decision
                <select name="decision" required defaultValue="">
                  <option value="" disabled>
                    Choose a decision
                  </option>
                  <option value="dismiss">Dismiss report</option>
                  {listing.state === 'published' && <option value="cancel">Cancel event</option>}
                </select>
              </label>
              <label>
                Decision reason
                <textarea
                  required
                  rows={2}
                  maxLength={300}
                  name="rationale"
                  placeholder="Keep personal details out of the review record."
                />
              </label>
              <button className="secondary" disabled={review.isPending || review.isSuccess}>
                Record decision
              </button>
              {review.error && <p role="alert">{review.error.message}</p>}
            </form>
          ) : (
            <p>Another administrator must review this report.</p>
          )}
        </>
      ) : (
        <div>
          <strong>{item.decision === 'cancel' ? 'Event cancelled' : 'Report dismissed'}</strong>
          <p>{item.rationale}</p>
          <small>
            Admin …{item.reviewerSuffix} · Revision {item.reviewedRevision} ·{' '}
            {item.reviewed && new Date(item.reviewed).toLocaleString()}
          </small>
        </div>
      )}
    </li>
  );
}

export function ReportQueue({ user }: { user: string }) {
  const [history, showHistory] = useState(false);
  const [page, setPage] = useState(1);
  const view = history ? 'history' : 'pending';
  const queue = useQuery({
    queryKey: ['admin', user, 'reports', view, page],
    gcTime: 0,
    queryFn: () =>
      api<{ items: Report[]; more: boolean }>('admin/reports?view=' + view + '&page=' + page),
  });
  return (
    <section className="panel stack">
      <div className="opsLine">
        <h3>Event reports</h3>
        <button
          className="textlink"
          onClick={() => {
            showHistory(!history);
            setPage(1);
          }}
        >
          {history ? 'Pending reports' : 'Review history'}
        </button>
      </div>
      <div className="opsLine">
        <p>{history ? 'Latest decisions' : 'Oldest pending reports first'}</p>
        <button className="textlink" disabled={queue.isFetching} onClick={() => queue.refetch()}>
          Reload reports
        </button>
      </div>
      {queue.error ? (
        <p role="alert">Could not load reports. Try reloading.</p>
      ) : queue.data ? (
        <>
          <ol className="stack">
            {queue.data.items.map((item) => (
              <Review item={item} key={item.id + '-' + item.listing.revision} />
            ))}
          </ol>
          {!queue.data.items.length && (
            <p>
              {history ? 'No reviewed reports on this page.' : 'No pending reports on this page.'}
            </p>
          )}
        </>
      ) : (
        <p>Loading reports…</p>
      )}
      {(page > 1 || queue.data?.more) && (
        <div className="opsLine">
          <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous reports
          </button>
          <span>{page}</span>
          <button
            className="secondary"
            disabled={!queue.data?.more}
            onClick={() => setPage(page + 1)}
          >
            Next reports
          </button>
        </div>
      )}
    </section>
  );
}
