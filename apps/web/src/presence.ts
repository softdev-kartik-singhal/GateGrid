import { useEffect } from 'react';
import { liveQuery } from 'dexie';
import { db } from './offline';

export function usePresence(event: string, gate: string, operator: string, online: boolean) {
  useEffect(() => {
    if (!online) return;
    let closed = false,
      stop = () => {};
    void import('socket.io-client')
      .then(({ io }) => {
        if (closed) return;
        const socket = io({ transports: ['websocket'], auth: { event, gate } });
        let count: number | null = null;
        function report() {
          if (socket.connected) socket.emit('heartbeat', count);
        }
        let next: number | undefined;
        const sub = liveQuery(() =>
          db.outbox.where('[operator+eventId]').equals([operator, event]).count(),
        ).subscribe({
          next: (n) => {
            count = n;
            window.clearTimeout(next);
            next = window.setTimeout(report, 1200);
          },
          error: () => {
            count = null;
            report();
          },
        });
        socket.on('connect', report);
        const timer = window.setInterval(report, 15000);
        stop = () => {
          sub.unsubscribe();
          window.clearInterval(timer);
          window.clearTimeout(next);
          socket.disconnect();
        };
      })
      .catch(() => {
        /* Scanner validation and upload use HTTP even if live reporting is unavailable. */
      });
    return () => {
      closed = true;
      stop();
    };
  }, [event, gate, operator, online]);
}
