# Phase 3 · Explaining gate check-in

## Beginner · Can the QR prove a person owns a ticket?

No. The QR contains a random ticket ID. Someone could forward a screenshot. The server checks the event, entry window and ticket state. The first valid claim wins. Identity matching would require an additional process.

## Intermediate · What if the response disappears?

In [Scanner.tsx](../../apps/web/src/Scanner.tsx), follow one scan from capture to retry. Retrying sends the same observation ID, gate, ticket and timestamp. The server checks current permission and returns the recorded decision. A new presentation gets a new ID and produces a separate duplicate observation. One admission can therefore have two recorded attempts.

## Advanced · How do two phones compete for one assignment?

Read [requireScanner](../../apps/api/src/features/events/gates.ts). Both transactions may read an unbound membership. Both write the same document, so one must retry and see the winner's lease. A session cookie can be copied, so the lease cannot establish hardware identity.

## Performance exercise

Reading a frame costs time and memory proportional to its pixel count. Cropping and limiting the sampled square to 640 pixels per side bounds that work. Compare decode latency and missed scans under poor lighting before raising the sampling rate. Chrome's simulated stream tests the decoding path. A real phone is needed to evaluate focus and glare.
