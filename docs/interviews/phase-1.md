# Phase 1 · Race-safe registration and admission

## A short demonstration

Run `npm run demo`. Show the 50 HTTP outcomes in `.local/demo.json`. In [the demo test](../../apps/api/tests/demo.test.ts), follow the two ordinary attendee signups, then the pre-provisioned 50 sessions. All 50 reservations still cross HTTP authentication and MongoDB. The owner and an assigned volunteer use separate cookies. Their physical admissions are simulated. The last request repeats the winning observation. Compare both summary reads with the stored scan and ticket counts.

## Follow a request in the code

1. [app.ts](../../apps/api/src/app.ts) applies headers, request IDs, limits and the origin and JSON checks. [Routes](../../apps/api/src/features/events/routes.ts) resolve the session and validate identifier and body formats. Authentication establishes who called. Authorisation checks what that account may do for this event.
2. [Registration](../../apps/api/src/features/registrations/service.ts) looks up a successful request by event and key. A replay must belong to the same attendee. Otherwise check prior registration, conditionally decrement positive remaining capacity before closing, insert a registration and issue an opaque UUID ticket. A failed insert aborts the whole transaction.
3. [Admission](../../apps/api/src/features/scans/service.ts) checks event permission inside the transaction. A matching scan ID returns the saved decision. A new ID attempts an atomic claim on an active, valid, unused ticket. A competing physical scan records a duplicate linked to the winner. A new rejection also receives an observation. Failures return a code and correlation ID.
4. [Summary](../../apps/api/src/features/events/service.ts) reads the event and counts checked-in tickets in one snapshot. This avoids mixing counts from two instants. The count takes work proportional to matching index entries and avoids a shared attendance counter on every scan.

## Beginner

**What is a race condition?** Two callers read one seat before either has written. Both can issue a ticket if they save independently. Put the check and decrement in one database operation. The second request must still match `remaining > 0` at write time.

**Why are there three identifiers?** An event defines scope. A ticket represents one entitlement. A scan ID records one attempt. Two physical attempts create two IDs. Repeating a request because its reply vanished reuses the original ID.

**Why is a valid QR insufficient?** A copied credential can be authentic. Admission also depends on the event, validity interval, status and previous use. Phase 1 accepts the opaque ID via JSON. QR rendering comes later.

## Intermediate

**Which ACID properties did you use?** Atomicity rolls back a reservation if ticket creation fails. Business rules and unique indexes maintain consistency. Snapshot reads and conflicting writes isolate competing claims on the same document. Majority acknowledgement supplies the chosen durability policy. A single local node cannot survive the loss of that machine.

**What happens on timeout after commit?** The client resends the identical operation. The saved booking or observation is read before checking current capacity or usage. A new payload under the same successful key yields 409. Failed validation and sold-out attempts do not reserve keys. Transaction callbacks may rerun, so never send email or emit irreversible side effects inside them.

**How did you test rollback?** In the isolated test database a temporary collection validator rejects a ticket or scan insertion. We then inspect the other records and retry after restoring the validator. This proves rollback at the database boundary.

**What is the complexity?** A fixed number of indexed point lookups and inserts typically costs O(log n) per index operation, excluding retries and I/O. A request holds O(1) business records. The observation log grows O(s) for s distinct attempts. The summary count visits roughly O(log n + k) index entries for k confirmed tickets. Concurrent retries and disk latency affect actual response time.

## Advanced

**Why can different Node processes remain correct?** A process mutex only coordinates its own memory. MongoDB rechecks the write predicate and enforces unique indexes for every writer. Registration transactions contend on one event. Scanners for different tickets generally update different documents. Measure conflict rates before sharding or adding a queue.

**Does snapshot isolation prevent every anomaly?** No. Two transactions can read a shared condition and change disjoint documents. Here competing writers explicitly touch the same seat counter or ticket. Unique indexes also guard same-key inserts. The driver can retry transient write conflicts. Competing inserts for the same rejected scan ID are re-read after a duplicate-key error.

**Which security and scaling issues remain?** Email ownership is unverified. Salted password derivation consumes memory and worker-pool time. An IP limiter can penalise a campus behind one public IP and resets on restart. A deployment needs shared limits, trusted proxy configuration, login abuse monitoring, device revocation and a data retention policy. Session identity alone cannot establish physical device identity.

**How would this change offline?** A disconnected phone cannot check another phone's latest writes. Either wait for server authority, accept provisionally and reconcile, or assign exclusive ownership. Browser storage must commit before provisional feedback. Even a perfect database cannot reverse a physical entry.

## Practice change

Trace the failed ticket insert in [the rollback test](../../apps/api/tests/invariants.test.ts). Predict the counts before looking at the assertions. Then explain which invariant would break if the decrement ran outside the transaction.
