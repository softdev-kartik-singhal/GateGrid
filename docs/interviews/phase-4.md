# Phase 4 · Offline entry questions

## Beginner · What happens when Wi-Fi disappears?

The service worker can load the prepared scanner and QR decoder. IndexedDB holds the roster and queued observations. If the gate has no usable roster, staff must pause. Walk through the [outage rehearsal](../../README.md#rehearse-an-outage-in-chrome).

## Intermediate · Why write three records together?

A used marker alone would block a valid retry while losing the observation. An observation without an outbox record could remain undiscovered by a future uploader. In [observe](../../apps/web/src/offline.ts), abort the outbox write and verify that all three counts remain zero. The browser test does this with a simulated storage error.

## Advanced · Can two disconnected scanners both admit one ticket?

Yes. They can each read a snapshot where the ticket is unused. A local unique key coordinates tabs on the same origin and profile. It cannot coordinate disconnected phones. A future synchroniser must preserve both observations and select one canonical admission. The organiser must decide whether that physical risk is acceptable before enabling the policy.
