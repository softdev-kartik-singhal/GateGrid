# GateGrid

**Kartik Singhal · Computer Science Engineering · MITS Gwalior**

## 01 · The story in one minute

**What happens when two people show copies of the same QR code at different gates, and one gate loses its connection?** That question explains most of GateGrid’s architecture.

> GateGrid is a full-stack event registration and admission system. I built it around two rules. An event cannot sell more seats than it has, and a ticket can have at most one confirmed admission. React handles ticketing and gate operations. Express and MongoDB enforce the rules. A disconnected scanner can record a provisional entry in IndexedDB and reconcile it later. If two devices accept the same pass offline, the server preserves both observations, confirms one and flags the other for review.

> I tested the final-seat race with 50 competing requests and investigated slow registrations under contention. In two short ten-client runs, registration p95 fell from 387 ms to 63 ms after I added bounded per-event queuing. The median increased, so there is a real trade-off.

### How to use this guide

| Time available | Rehearse                                                        |
| -------------- | --------------------------------------------------------------- |
| 5 minutes      | This pitch, the two-phone example in §10 and the numbers in §15 |
| 20 minutes     | Draw §03, explain §§07–11 and answer §18 without notes          |
| One evening    | Trace the code links, run §16 and practise the demo in §17      |

**Scope.** Portfolio release candidate through commit `76a204f`. The examples describe fictional events. The measured workload used CI infrastructure. Live Atlas access, a physical-phone rehearsal, external email delivery and public deployment require separate verification.

[Repository](https://github.com/softdev-kartik-singhal/GateGrid) · [Visual walkthrough](../README.md) · [Project milestones](../ROADMAP.md)

## 02 · How the project grew

Each milestone answered a question raised by the previous one. Commit IDs make the sequence reproducible with `git show --stat <commit>`.

| Milestone                      | Problem and implementation                                                                                            | Commit                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 0. Define guarantees           | Separate a booking, a ticket, an attempt and an admission before designing APIs.                                      | `9e031ed`              |
| 1. Online core                 | Add cookie sessions, transactional seat claims and retry-safe scans. Use isolated replica databases for races.        | `abdb980`              |
| 2. Web portal                  | Serve a React build from Express. Add discovery, reservation, ticket history and organiser pages.                     | `b833841`              |
| 2. Event lifecycle             | Add private invitations, drafts, revision checks, cancellation and recovery links.                                    | `20e6fdc`              |
| 3. Gate operations             | Scope volunteers to gates and sessions. Generate passes and read camera frames locally.                               | `1068cdf`, `fdf5d28`   |
| 4. Offline preparation         | Cache the scanner shell and save a short-lived roster and pending work.                                               | `ec8a2dd`              |
| 5. Reconciliation              | Replay stable IDs, classify conflicts and show organiser review.                                                      | `bba8ba6`              |
| 6. Operations                  | Add Socket.IO updates, analytics, device freshness and CSV exports. Move application storage to Atlas.                | `e1a3fe8`, `f2ea828`   |
| 7. Extensions                  | Add FIFO promotion, durable notifications, access history, exclusive gates, administrator controls and event reports. | `8ba2d1d` to `462169c` |
| 8–9. Verification and delivery | Benchmark, pace writes, package the container, rehearse restoration and handle startup outages.                       | `4560123` to `a3b226a` |
| Onboarding                     | Add a replayable Driver.js tour that follows visible controls.                                                        | `76a204f`              |

**Why this order?** First establish what the server guarantees. Offline entry then becomes a deliberate policy choice with a testable reconciliation rule.

## 03 · Draw the architecture

GateGrid is a **modular monolith**. One Node process serves the built React site, HTTP API and Socket.IO connections. Feature modules share MongoDB transactions. A separate service per feature would complicate atomic updates and deployment at this scale.

```text
 Attendee             Organiser             Gate volunteer
     |                    |                       |
     +----------- React application --------------+
                |                  |             |
             HTTP JSON         Socket.IO      Camera
                |                  |             |
        Express /api/v1     refresh signals    jsQR
                |            and presence       |
       auth -> validation -> services       IndexedDB
                |                              |
          Mongoose transactions <--- HTTP sync batches
                |
       MongoDB Atlas replica set
                |
      durable promotion notices
                |
       development dispatcher
           /             \\
     direct call      BullMQ + Redis
           \\             /
          private mail preview
```

### Follow one button click

An attendee chooses **Reserve free ticket**. React sends a request with a stable key. Express authenticates the session, validates the request and calls the registration service. MongoDB commits the event counter, registration and ticket together. React refreshes its ticket query. The organiser receives a change signal and fetches a new snapshot.

### Identify the authority

MongoDB owns confirmed business state. IndexedDB owns unsynchronised observations on one browser profile. The React query cache holds replaceable views. Socket.IO tells the UI when to refresh. Redis can schedule preview work. Losing a cache or socket connection must never decide whether someone owns a seat.

[Sequence diagrams](architecture/flows.md) · [API entry point](../apps/api/src/app.ts) · [Server lifecycle](../apps/api/src/server.ts)

## 04 · Which technology handles what?

| Technology                                            | Responsibility in GateGrid                                                                                                                     |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript and npm workspaces                         | Strict types across two apps, one dependency lockfile and root scripts. Types disappear at runtime, so network payloads still need validation. |
| React 19, React DOM, React Router                     | Render views, share layouts and map URLs to tickets, discovery, scanning, administration and organiser pages.                                  |
| Vite, Tailwind CSS, custom CSS, Lucide, Inter         | Build and split assets, generate the scanner worker, style responsive layouts, icons, focus states and themes.                                 |
| React Hook Form and TanStack Query                    | Manage form inputs, mutations, server caches, refreshes and loading states.                                                                    |
| Driver.js                                             | Highlights existing controls on demand. Optional onboarding has no backend dependency.                                                         |
| qrcode.react, jsQR, pdf-lib                           | Draw the QR, decode camera images in-browser and export a downloadable pass.                                                                   |
| Service worker, Cache Storage, IndexedDB and Dexie    | Load the scanner offline and persist roster data, used tickets, observations, upload queue and acknowledgements.                               |
| Node.js, Express 5, Zod                               | Run HTTP handlers, authenticate, validate inputs and dispatch business operations.                                                             |
| Node crypto, cookie, Helmet, express-rate-limit, Pino | Password derivation, opaque token handling, HTTP protections, request limits and structured diagnostics.                                       |
| Mongoose and MongoDB Atlas                            | Schemas, indexes, atomic updates, transactions and snapshot reports.                                                                           |
| Socket.IO and socket.io-client                        | Event-scoped change signals, connection recovery and scanner telemetry.                                                                        |
| BullMQ, Redis and ioredis                             | Optional development queue, job retries and Redis connection driver.                                                                           |
| Vitest, Supertest, Playwright, k6                     | Test business invariants, HTTP boundaries, browser journeys and synthetic load.                                                                |
| ESLint, Prettier, Docker, Compose and GitHub Actions  | Check code, package the runtime and reproduce isolated verification.                                                                           |

[Frontend dependencies](../apps/web/package.json) · [Backend dependencies](../apps/api/package.json) · [Root scripts](../package.json)

## 05 · How the frontend works

### Start at the route

[main.tsx](../apps/web/src/main.tsx) mounts the query provider and browser router. Express returns the SPA entry point for recognised deep links. This makes a direct refresh of `/tickets` work. The API shares the origin, so the browser can send the session cookie without exposing its value to React.

| Route                                               | What to explain                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `/`                                                 | Discover debounces search by 250 ms. The API filters and paginates listings.                |
| `/events/:id`                                       | Details checks visibility. The UI offers booking, a waitlist or a link to an existing pass. |
| `/signup`, `/login`, `/forgot`, `/verify`, `/reset` | Forms, allowlisted return paths and single-use account links.                               |
| `/tickets`                                          | Personal passes, waiting positions, promotion alerts and PDF download.                      |
| `/organise`                                         | Event lifecycle, team access, policy, live dashboard and conflict review.                   |
| `/scanner`                                          | Event and gate selection, camera or manual input, offline preparation and sync.             |
| `/admin`                                            | Platform snapshot, account controls and independent moderation.                             |

### State belongs in different places

A search field is component state. A ticket list is server data keyed by user in TanStack Query. A pending offline entry must survive refresh, so it goes to IndexedDB. A theme choice and tour dismissal are lightweight browser preferences.

### Onboarding was the last feature

[Tour.tsx](../apps/web/src/Tour.tsx) invites first-time visitors on Explore, My tickets and Organise. The navigation always offers replay. The [steps module](../apps/web/src/tourSteps.ts) loads on demand and skips absent targets. A route or account change destroys the tour. Reduced motion, keyboard navigation and restored focus support accessibility. The preference is shared within the browser profile.

**Interview follow-up.** Hiding an admin link improves usability. The API still checks privileges on every protected request.

## 06 · Identity, permissions and trust

**Authentication** establishes who sent the request. **Authorisation** evaluates what that account can do to a particular event, gate or report.

1. Registration accepts email and password through a strict schema. The client cannot supply an administrator flag. Passwords are salted and derived with Node’s asynchronous scrypt.
2. Login verifies the derived value and creates a random session token. The browser receives an HttpOnly, SameSite Strict cookie. HTTPS enables Secure. The database stores the token digest.
3. Each authenticated request checks the token, session expiry, user version and suspension status. Sessions last eight hours. A TTL index performs cleanup, which may run after expiry.
4. State-changing requests require JSON, the custom `X-GateGrid` header and an allowed Origin when present. Helmet sets browser policies. Zod rejects unexpected fields.
5. Logout deletes the session. Password reset, suspension and administrator privilege changes invalidate prior sessions. A stale login finishing after deletion still carries an older account version.

| Principal              | Allowed scope                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Attendee               | Access visible events, personal tickets and permitted reporting.                        |
| Organiser              | Create events and manage only events they own.                                          |
| Volunteer              | Event-specific membership for one gate. A live scanner session can bind for four hours. |
| Verified administrator | Platform reporting, account controls and moderation. Event ownership remains separate.  |

A private listing requires ownership or a verified invitation. Unauthorised event lookups can return 404 to avoid revealing private listings. Account verification and recovery links expire after 15 minutes. Development writes previews locally. Production email delivery remains unconfigured.

**Show the code.** [Authentication](../apps/api/src/features/auth/service.ts) · [Cookie and request handling](../apps/api/src/features/auth/routes.ts) · [Gate permission checks](../apps/api/src/features/events/gates.ts) · [Security tests](../apps/api/tests/security.test.ts)

## 07 · Data modelling and invariants

A **registration** associates one person with one event. A **ticket** grants admission. A **scan** records an observation. A **conflict** records an offline result requiring review. Separating these records lets one ticket have many observations and only one confirmed entry.

```text
User ----< Registration >---- Event ----< Membership >---- User
                 |              |
              Ticket         Waiting
                 |
                 +----< Scan ---- optional Conflict
                 |
             acceptedScanId ---- winning scanId
```

| Rule                                        | Where it is enforced                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| One booking per person per event            | Unique registration index on event and attendee                                                         |
| One registration request identity per event | Unique event and key pair plus a check that the caller owns the replay                                  |
| One ticket per registration                 | Unique registration reference on the ticket                                                             |
| One observation per request                 | Unique event and scanId pair                                                                            |
| At most one accepted observation            | Conditional ticket update plus a unique partial scan index on event and ticketId for accepted decisions |
| One promotion notice per booking            | Unique registration reference on Notice                                                                 |

**Why a partial index?** A unique index across every scan for a ticket would discard legitimate evidence of repeat attempts. Restricting uniqueness to accepted decisions preserves those observations.

**Why MongoDB?** The event counter, embedded gates and conditional document updates map naturally to the workload. Booking still spans documents, so it requires transactions on a writable replica set. A relational design with unique constraints and a transactional conditional update would also work. MongoDB does not remove the need to design relationships.

[Dictionary and sample records](database/dictionary.md) · [Ticket schema](../apps/api/src/features/registrations/models.ts) · [Scan indexes](../apps/api/src/features/scans/models.ts)

## 08 · Walk through the last-seat race

An event has three seats. Two are taken. Fifty accounts try to book the last one.

**The bug in a naive design.** Two requests read one remaining seat before either writes. If both create a ticket and then save zero, the displayed count looks right even though the event is oversold.

### GateGrid’s request path

1. The UI sends `POST /api/v1/events/{event}/registrations` with an empty JSON body, session cookie, custom header and stable UUID in `Idempotency-Key`.
2. Express validates the identity and input. A per-event queue reduces competing work inside this process. Its bound is 64 requests including the active writer.
3. The transaction first looks for a matching request and checks its owner. It rejects an existing attendee registration under another key.
4. A conditional update matches a visible, eligible event with remaining capacity. The simplified condition is `remaining > 0` with `$inc: { remaining: -1 }`.
5. The service writes the registration and ticket using the same database session. If ticket insertion fails, the seat decrement and registration roll back.
6. Creation returns 201. A successful replay returns 200 with the original IDs. Sold-out or conflicting attempts return 409. Overload can return 429.

### What if there are two API servers?

Both have independent queues. Competing transactions still write the same event document. MongoDB can retry a write conflict using a fresh snapshot. The capacity predicate and unique indexes remain decisive. The direct-writer test deliberately bypasses pacing.

**Evidence.** The recorded race produced one new booking, 49 sold-out responses, three tickets and zero remaining seats. [Recorded run](verification/phase-1.json) · [Service](../apps/api/src/features/registrations/service.ts) · [Rollback and concurrent writer tests](../apps/api/tests/invariants.test.ts)

## 09 · From QR code to admission

The QR encodes an opaque ticket identifier. A random UUID makes guessing difficult. A screenshot still works as a copy. The server has to decide whether the ticket can be used.

1. The ticket view uses qrcode.react. The printable pass uses pdf-lib. A volunteer can also enter the identifier manually.
2. [Camera](../apps/web/src/Camera.tsx) requests browser camera access and decodes frames locally with jsQR. The API receives identifiers, not a video stream.
3. The scanner generates a scan ID for this observation. Here is the request shape in shorthand.

```ts
// POST /api/v1/events/{event}/scans
const body = { gateId: 'main', ticketId, scanId, capturedAt };
```

4. The [scan service](../apps/api/src/features/scans/service.ts) checks authority at the gate and whether the observation already exists. For a fresh admission the conditional ticket update requires active status, an empty acceptedScanId and a valid window. The start is inclusive and the end exclusive.
5. The decision tells the volunteer what to do. A successful HTTP response can still report a duplicate, a wrong event, an invalid code, an early or expired pass, revocation or cancellation.

### The server commits, then Wi-Fi drops

| Next action                                       | Meaning                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Retry the same request with the original ID       | Recover the recorded decision after checking authority and matching request details. |
| Present the same QR again with a fresh scan ID    | Record a second observation. A duplicate refers to the original admission.           |
| Reuse an ID with different ticket or gate details | Reject the mismatch. Returning the earlier success could admit the wrong person.     |

**Interview distinction.** Idempotency protects one operation against retries. The conditional ticket update protects one ticket against different operations. Both are necessary.

## 10 · Two phones, one pass, no network

**Draw this timeline.** Both devices prepared valid rosters in provisional mode. Each device can see its own history.

| Time  | Gate A               | Gate B               | Server                         |
| ----- | -------------------- | -------------------- | ------------------------------ |
| 10:01 | Scans T offline      | Disconnected         | No admission                   |
| 10:02 | Still offline        | Scans a copy of T    | No admission                   |
| 10:03 | Waiting              | Reconnects and syncs | B wins the conditional write   |
| 10:04 | Reconnects and syncs | Confirmed            | A becomes a duplicate conflict |

A scanned first. B committed first. Device clocks cannot establish a trusted global order. Two people may already be inside. The organiser can investigate the discrepancy. Software cannot undo physical entry.

### Three different kinds of storage

- **Cache Storage** keeps the [scanner shell](../apps/web/worker.txt) and versioned assets available. The navigation fallback is scoped to the scanner. A cached page alone gives no authority to admit anyone.
- **IndexedDB via Dexie** holds the prepared roster, observations, local usage markers and pending uploads. The [roster service](../apps/api/src/features/events/roster.ts) binds the receipt to the event, gate and operator. It covers up to 5,000 eligible tickets and lasts at most 15 minutes, bounded by event and session expiry.
- **MongoDB** holds authoritative ticket and admission state. Later changes such as revocation may be invisible to a disconnected phone.

### Why a browser transaction?

[Offline code](../apps/web/src/offline.ts) computes SHA-256 over the roster ID, a separator and the ticket ID before opening the write transaction. The event and ticket marker, observation and pending upload commit together. A crash between separate writes could leave a used ticket with no upload. Clearing browser data can still destroy unsent work.

## 11 · Reconciliation and exclusive gates

[Browser sync](../apps/web/src/sync.ts) retries on connectivity, focus, visibility changes or manual action. It sends up to 20 observations per batch with a 20-second timeout. Jitter spreads retries when a venue reconnects.

[Server sync](../apps/api/src/features/scans/sync.ts) checks the receipt, capture window, current access, policy and ticket state. Each item has its own transaction. The client checks acknowledgement identity and decision details before clearing pending work. A malformed reply leaves work available for retry. A recorded refusal is a resolved upload that can still require human review.

| Policy      | Choose it when                           | Cost                              |
| ----------- | ---------------------------------------- | --------------------------------- |
| Online only | Immediate shared state matters most      | Connectivity loss stops entry     |
| Provisional | Keeping queues moving matters most       | Cross-device duplicates can occur |
| Exclusive   | A gate can be assigned one offline owner | Losing the owner can block entry  |

### How exclusive ownership works

1. Fix the gate layout before booking. Interpret the first eight hexadecimal digits of the ticket UUID as a number and take the remainder modulo the gate count. Changing that count would remap existing passes.
2. Reserve for 60 seconds. Persist the device handle before activation so the browser can recover ownership after a refresh.
3. Active ownership blocks competing writers for that partition, including online scans. Expiry stops further offline use. Automatically unlocking could race outstanding uploads.
4. Drain the outbox, seal the session and reconcile accepted and total counts before release.

**Defend the trade-off.** A lost device can strand a gate. Explain the risk before choosing this mode. Review the [decision record](decisions/0009-exclusive.md) and [browser tests](../apps/api/e2e/sync.spec.ts).

## 12 · Event changes, waitlists and notifications

### An organiser and two open tabs

Both tabs read revision 7. Tab A changes the event and advances the revision. Tab B submits a stale form. The update checks the expected revision and returns 409 on conflict. Reload before applying B’s changes. Capacity changes must also respect existing bookings. A revision check alone cannot enforce seat availability.

### A cancellation when the event is full

Suppose all ten seats are occupied and Priya joined the waitlist before Dev. An eligible cancellation frees one place. The promotion path selects the oldest eligible waiting entry and creates the registration, ticket and notification record transactionally. Priya takes the seat. Dev stays in line. If nobody qualifies, the seat becomes available. Revocation and cancellation retain history for investigation.

### Why save a notification before delivering it?

Sending during a transaction would make a database retry capable of repeating an external effect. Saving a durable notice with the promotion lets delivery resume independently.

| Component                                                       | Responsibility                                                                                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [Inbox](../apps/api/src/features/notifications/inbox.ts)        | Display notices to their owner. The UI refreshes about every 30 seconds.                                                               |
| [Delivery jobs](../apps/api/src/features/notifications/jobs.ts) | Development polling checks up to 50 items every 15 seconds. Optional BullMQ uses hosted Redis over TLS and passes IDs.                 |
| Worker                                                          | Claim a one-minute lease, retry with backoff and bound repeated failures. A deterministic file under .local/mail previews the message. |

**Scope.** A generated preview demonstrates the delivery workflow. Real email delivery would need a provider, delivery monitoring and a strategy for a crash after the provider accepts a message but before acknowledgement.

## 13 · Live operations and moderation

### What makes the dashboard live?

A committed change triggers a Socket.IO hint. The client groups nearby hints over roughly 450 ms and fetches an authorised report. That avoids transferring a full report for every scan. A reconnect should refresh from stored state because a disconnected client can miss hints.

- [Live operations](../apps/api/src/features/operations/live.ts) uses 15-second heartbeats. After 45 seconds without a fresh signal, treat the device state as unknown. Silence cannot prove a gate is empty.
- [Reports](../apps/api/src/features/operations/report.ts) include twelve five-minute buckets and the latest eight observations. Separate confirmed admissions from duplicate attempts and pending offline work. CSV exports need the same permission checks as reports.

### Who can intervene?

| Actor                  | Authority and limits                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Volunteer              | Work at assigned gates. A previous assignment does not guarantee access on the next request.                                                            |
| Organiser              | Manage their event, review conflicts and inspect reports. A review preserves the original scan decision.                                                |
| Platform administrator | Review platform reports and take moderation actions. A separate CLI controls the verified account’s admin grant. Privilege changes invalidate sessions. |

### Explain a report from start to finish

A reporter can flag an event version once. A verified independent administrator reviews it and dismisses the report or cancels the event. Cancellation and moderation state change together. Checked-in history survives and waiting entries are removed. Audit displays use shortened identifiers. Account suspension blocks login and leaves tickets intact.

**Follow-up.** Why keep history? A later investigation needs to distinguish what a scanner saw, what the server confirmed and what a reviewer decided. Overwriting the first record would erase that distinction.

## 14 · Testing and debugging stories

| Layer           | Tool and question                                                                          | Evidence to explain                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Logic           | Vitest · does a rule hold at its boundaries?                                               | Test a timestamp at the end of a validity window and an expired roster.                                                                                |
| API and storage | Supertest and isolated MongoDB replica set · do simultaneous requests preserve invariants? | Race 50 requests for one place. Inspect ticket and registration counts as well as responses.                                                           |
| Browser         | Playwright · can a person complete the flow?                                               | Exercise offline sync, mobile layout, tour dismissal and replay. A simulated viewport cannot establish real camera reliability.                        |
| Load            | k6 · what happens under contention?                                                        | Measure latency percentiles and validate final database state.                                                                                         |
| Delivery        | GitHub Actions · can a fresh machine repeat the checks?                                    | Inspect the [tour CI run](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/52365136087), including the packaged application smoke test. |

### Debugging story for a behavioural round

**Situation.** Safari showed a blank page during local HTTP development. **Task.** Restore local loading while preserving production security. **Action.** Trace the document and its JavaScript requests separately. Helmet’s upgrade-insecure-requests directive could upgrade local resources to HTTPS even though the development listener served HTTP. Scope the exception to development. **Result.** The fix is in commit 4c48113. For a regression check, inspect both environments’ response headers and verify that the browser actually loads the bundle.

### A second story about packaging

The optional job path exposed a missing ioredis dependency. A working default path had hidden the problem. Inspect commit 0a19c9f and explain why clean installs and exercising optional startup paths matter. A green frontend build says little about a background worker’s runtime dependencies.

## 15 · The performance experiment

**Hypothesis.** Concurrent registrations keep updating the same event document. Putting requests for that event into a bounded first-in, first-out queue within each Node process might reduce database retries.

The [performance report](verification/performance.md) compares 4560123 and 6ecbe8f. Each run used 1, 5 and 10 clients. Each stage created 120 registrations, attempted 100 distinct online scans and 20 repeats, then uploaded one batch of 20 offline observations.

| Ten clients                                |  Baseline |     Paced |
| ------------------------------------------ | --------: | --------: |
| Registration median                        |  39.78 ms |  50.89 ms |
| Registration p95                           | 387.40 ms |  62.82 ms |
| Registration p99                           | 750.84 ms |  64.00 ms |
| Registrations per second                   |     83.97 |    187.50 |
| Server write conflicts during registration |       356 |         0 |
| Scan p95                                   |  39.83 ms |  35.01 ms |
| Scans per second                           |    296.30 |    358.21 |
| One sync batch                             | 103.32 ms | 118.13 ms |

### How to interpret it

The 95th percentile is the time at or below which 95% of the sampled requests finished. The reduction was (387.40 − 62.82) / 387.40 ≈ **84%**. Median registration rose about 28%. Queuing can add waiting time even when it reduces contention. All six stages had zero unexpected HTTP outcomes and zero duplicate canonical admissions.

**Limits.** Different shared runners, short runs, no separate warmup and one sync sample per stage. Scan latency also varied outside the queue. Camera decoding, Atlas network latency and multiple servers were outside this experiment.

**Next experiment.** Repeat alternating versions on matched hardware after warmup. Compare one hot event with many independent events. Track queue wait, rejected requests and database conflicts separately.

## 16 · Rebuild and release

Use Node.js 22.18 or later in 22.x, or 24.x. Run these commands from the repository root. The lockfile pins dependency resolution.

```sh
npm ci
cp -n .env.example .env
```

Set MONGODB_URI privately in .env to the Atlas SRV connection with the gategrid database. Configure Atlas network access for the client. Keep APP_ORIGIN aligned with the browser origin. Never include a live URI in a demo, screenshot or commit.

```sh
npm run build
npm run dev
# In another terminal
curl -i http://127.0.0.1:4100/api/v1/health/live
curl -i http://127.0.0.1:4100/api/v1/health/ready
```

Open http://127.0.0.1:4100/ and use npm run web:watch for frontend changes. The API serves the compiled browser files.

### When the page loads but booking fails

Liveness means the process responds. Readiness checks whether it can serve data. Development can serve the shell while retrying Atlas every 30 seconds. A 503 calls for checking cluster status, network access and TLS. Keep certificate verification enabled. Production waits for the database. Confirm readiness before a live interview.

### Delivery checklist

- Run npm run format:check, npm run lint, npm run typecheck and npm run build. Use isolated disposable databases for integration tests in CI. Keep tests away from the application’s Atlas data.
- Docker packages the app for a non-root runtime. Terminate HTTPS at a trusted proxy, configure the public origin and inject secrets at runtime.
- Follow the [release checklist](release.md) for rollout, recovery and restore rehearsal. A passing image smoke test alone cannot establish that a public deployment or Atlas connection is healthy.

## 17 · Five-minute demonstration

| Clock | Show                                                      | Explain                                                                                            |
| ----- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 0:00  | Explore and Take tour                                     | Identify attendee, organiser and volunteer. Explain how the optional walkthrough adapts.           |
| 0:40  | A fictional event open for registration                   | Reserve the last place. Point out when the capacity check actually runs.                           |
| 1:30  | My tickets and the scanner                                | Present the pass twice as two observations. Compare accepted and duplicate decisions.              |
| 2:30  | A second unused ticket and a prepared provisional scanner | Disconnect after preparation. Admit provisionally. Reload and reconnect. Watch pending work clear. |
| 3:40  | Organiser report                                          | Explain attempts versus admissions. Draw the two-phone failure from §10.                           |
| 4:30  | Performance report                                        | Give the p95 result, the median trade-off and one limitation.                                      |

Prepare fictional accounts with the right permissions, a valid event window and two passes. Use an extra event for the second pass if needed. Check readiness first. Keep [screenshots](screenshots) available if the network fails and identify them as recorded evidence.

### Résumé wording

- Built a TypeScript ticketing system with transactional capacity checks, retry-safe QR admission and offline reconciliation using React, Express, MongoDB and IndexedDB.
- Reduced registration p95 from 387 ms to 63 ms in a short synthetic ten-client comparison using bounded per-event queues. Verified admission uniqueness across six workload stages.

### Practise ownership

Describe which choices you made, where coding assistance helped and what you verified personally. Rehearse one modification without notes. For example, add a new scan refusal reason on a practice branch. Trace validation, persisted decisions, client labels, report totals, API documentation and tests. Explain how older offline clients should handle the unfamiliar result.

## 18 · Interview practice

### Why use MongoDB when bookings are relational?

The event document gives a single place to guard capacity. Transactions coordinate related documents and unique indexes enforce identity. A relational design with foreign keys and a conditional seat update would also fit. MongoDB requires deliberate reference checks and replica-set support for transactions.

### Can Node.js have a race if JavaScript is single-threaded?

Yes. Request A can await a database read while B runs. Both can see the same old value. Put the condition in the database write. The process queue reduces competition only among requests reaching that process.

### What guarantee does sync provide?

An observation may be sent many times. Stable identity and conditional writes let those attempts converge on one stored result. A lost device can still lose unsent observations. A duplicate physical entry can occur in provisional mode.

### Why use both HTTP and Socket.IO?

HTTP handles commands and retrieves authoritative snapshots. Socket.IO tells clients when a refresh is useful. If a hint disappears during a disconnect, fetching a new snapshot restores the view.

### What would break first across multiple API replicas?

Each process has its own queue and live connections. Keep database checks, coordinate live fan-out through a shared adapter and measure contention before adding distributed scheduling. Check load balancer behaviour for polling transports.

### How would you test a lost response?

Commit a scan, discard the reply and resend the same payload. Assert identical decisions and one admission. Then change the ticket while keeping the scan ID and expect rejection. Finally submit the original ticket with a fresh ID and expect a duplicate.

### What would you improve before a real festival?

Rehearse on actual phones under unreliable connectivity, test lost-device recovery, verify backups, monitor queue age and readiness, and run sustained multi-instance tests. Agree with organisers on whether to stop entry during outages or accept provisional risk.

## 19 · Interview-day revision sheet

**Opening line.** GateGrid manages event capacity and QR admission even when a venue loses connectivity. The most interesting problem is deciding what a disconnected scanner can safely promise.

### Draw these paths from memory

```text
React → Express → conditional seat claim → registration + ticket
QR → scan ID → conditional ticket write → decision → report
Offline → IndexedDB outbox → retry → confirmation or conflict
```

| Prompt                  | Recall                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------- |
| One seat                | Guard the update, commit related records together, enforce uniqueness.             |
| Same request twice      | Same scan ID and matching payload recover the decision.                            |
| Same pass twice         | New scan ID, same ticket, one canonical admission.                                 |
| Two disconnected phones | First valid server commit wins. Physical duplication remains possible.             |
| Exclusive mode          | Fixed partition, one owner, drain and seal before release.                         |
| Cache vs database       | Cache Storage loads the scanner. IndexedDB stores local work. MongoDB confirms it. |
| Jobs vs live updates    | BullMQ schedules optional work. Socket.IO prompts a report refresh.                |
| Blank screen            | Inspect JavaScript requests, protocol and security headers.                        |
| Shell works, data fails | Check readiness and Atlas connectivity.                                            |

### Numbers worth remembering

- **50** competing requests for the final seat in a correctness test.
- **15 minutes** maximum roster life. **20** observations per sync batch.
- **387 → 63 ms** registration p95 at ten synthetic clients. Median **40 → 51 ms**. Different runners. No production throughput claim.

**Closing question to practise.** What happens if the database commits but the user never sees the response? Answer with the scan ID, an authorised retry and the distinction between a repeated request and a second physical presentation.
