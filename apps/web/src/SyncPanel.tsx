import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { db } from './offline';
import type { useSync } from './sync';
import { RefreshCw } from 'lucide-react';

export type SyncState = ReturnType<typeof useSync>;
export function SyncPanel({
  operator,
  sync,
  pending,
  online,
}: {
  operator: string;
  sync: SyncState;
  pending: number;
  online: boolean;
}) {
  const [history, update] = useState<{ scanId: string; decision: string; at: number }[]>([]);
  useEffect(() => {
    const sub = liveQuery(() =>
      db.acknowledgements
        .where('[operator+at]')
        .between([operator, 0], [operator, Infinity])
        .reverse()
        .limit(10)
        .toArray(),
    ).subscribe({ next: update, error: () => update([]) });
    return () => sub.unsubscribe();
  }, [operator]);
  const last = history[0];
  return (
    <div className="syncPanel stack">
      <div className="actions">
        <b>{pending} pending sync</b>
        {pending > 0 && (
          <button
            className="secondary"
            disabled={!online || sync.status.startsWith('Syncing')}
            onClick={sync.retry}
          >
            <RefreshCw />
            Sync now
          </button>
        )}
      </div>
      {!online && pending > 0 && (
        <small>Saved locally. Keep browser data until sync completes.</small>
      )}
      {online && sync.status && <p role="status">{sync.status}</p>}
      {last && (
        <details>
          <summary>
            Last sync {new Date(last.at).toLocaleTimeString()} ·{' '}
            {last.decision === 'accepted'
              ? 'Confirmed'
              : 'Conflict · ' + last.decision.replaceAll('_', ' ')}
          </summary>
          <p>Recent results on this device</p>
          {history.map((h) => (
            <div key={h.scanId}>
              <small>
                {new Date(h.at).toLocaleString()} · {h.scanId.slice(0, 8)} ·{' '}
                {h.decision === 'accepted'
                  ? 'Confirmed'
                  : 'Conflict · ' + h.decision.replaceAll('_', ' ')}
              </small>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
