# Phase 5 · Reconciliation interviews

## Beginner · Why can two scanners both show provisional entry?

A disconnected browser sees only its roster and local usage. Two profiles can independently accept the same copy. The first successful server claim determines confirmed attendance. The actual order of physical arrivals remains unknown.

## Intermediate · What if the server saves the first ten items and the response disappears?

Resubmit the same IDs. The existing observations return their saved decisions. The remaining observations can commit independently. In [sync.ts](../../apps/web/src/sync.ts), find the transaction that removes acknowledged outbox rows. An access error must leave the row pending.

## Advanced · What guarantees survive concurrent uploads?

The conditional update claims an unused ticket. Unique indexes enforce one accepted scan per ticket and a single record per event and observation ID. The MongoDB transaction couples a rejected provisional observation to its conflict. The browser and server have separate transaction boundaries, so retries can still cross the network multiple times.

## Exercise

Run the [two-profile test](../../apps/api/e2e/sync.spec.ts) with `npm run e2e -- --grep "two profiles"`. Explain why a dropped reply creates no extra observation, why the other profile produces a conflict and why marking it reviewed leaves attendance unchanged.
