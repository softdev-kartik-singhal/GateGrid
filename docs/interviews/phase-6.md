# Phase 6 · Live operations interviews

## Beginner · Why are the two percentages different?

Two confirmed entries from two registrations at a three-seat event give a 100% check-in rate and 66.7% capacity utilisation. Without any registrations the check-in rate is undefined.

## Intermediate · What if the browser misses five notifications?

It requests a fresh snapshot on reconnect. The dashboard never increments its totals based on socket message count. A duplicate signal costs an extra read without changing attendance. See [the browser test](../../apps/api/e2e/analytics.spec.ts).

## Advanced · How do you detect a disconnected scanner?

Closing a connection explicitly marks it stale. A crashed device may disappear silently, so the server also checks heartbeat age. A missing report leaves its pending count unknown. The browser can show the last contact time, but only the disconnected profile knows its current local queue.

## Exercise

Open a live dashboard and a separate scanner. Record the check-in and capacity percentages. Admit one ticket, repeat it, and compare the gate and event CSV rows. Explain why the observation and duplicate counts rise on the second attempt while confirmed attendance stays fixed.
