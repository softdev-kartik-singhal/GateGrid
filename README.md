# GateGrid

[Interview guide](docs/GateGrid-Interview-Guide.md) · [Printable PDF](docs/GateGrid-Interview-Guide.pdf) · See page 19 for the revision sheet.

**Seamless Entry. Even Offline.**

An event ticketing and attendance project by Kartik Singhal, MITS Gwalior.

At a crowded campus event, two volunteers can scan copies of the same ticket. The first milestone answers a concrete question. Can the server record both attempts, admit once and survive a lost reply?

**Portfolio release candidate.** [Measured performance](docs/verification/performance.md) · [Docker release and recovery](docs/release.md) · [Demo, résumé and interview kit](docs/portfolio.md)

Explore upcoming events, create an attendee account, reserve a seat and find the ticket after signing back in. Organisers can publish events and see registration, remaining capacity and confirmed entry counts. Use fictional data for local rehearsals.

![GateGrid discovery with fictional events](docs/screenshots/desktop.png)

[Mobile preview](docs/screenshots/mobile.png) · [Browser flow and interview guide](docs/interviews/phase-2.md) · [Roadmap](ROADMAP.md)

## Take the guided tour

On your first visit to Explore, My tickets or Organise, select **Start tour**. Use **Next**, **Back** or the arrow keys to move between steps. Press **Escape** to leave. Dismissing the invitation or starting the tour hides the invitation in this browser. **Take tour** in the navigation always starts a fresh walkthrough of the available controls.

Driver.js highlights visible controls for the current page and account. Open Explore for search, filters and booking tips. On My tickets, an active pass adds an entrance tip. The tour never books a seat or starts the camera. It uses a single local preference and does not send tour activity to Atlas.

## Try the waitlist

Open a sold-out event while signed in and choose **Join waitlist**. Under **My tickets**, check your position or leave. A place in line reserves no seat. The list expires when registration closes.

As organiser, find the waiting count under **Organise**, edit the event and increase capacity. Saving issues free tickets to the first people in line before any surplus seats become available. Refresh **My tickets** as the attendee to see your pass. Revoking a ticket still retains the seat. The promotion alert appears on **My tickets** and stays until marked as read. While open, the page checks for new alerts every 30 seconds.

### Notification delivery

Development writes a private preview under `.local/mail/promotion-<id>.txt`. No message goes to an external inbox. Keep previews private and use fictional accounts. Production currently provides in-app alerts only.

With no Redis configuration, the development process checks Atlas every 15 seconds for pending previews. To exercise BullMQ, set `REDIS_URL` in the ignored environment file to a dedicated hosted TLS Redis endpoint with password authentication, no query parameters and no database path. Restart the API. No local Redis installation is required. The queue receives only a notice ID. Verify the [worker tests](apps/api/tests/notifications.test.ts), [queue integration test](apps/api/e2e/waitlist.spec.ts) and [retry design](docs/decisions/0007-notifications.md) before changing delivery.

[Promotion transaction](docs/decisions/0006-waitlist.md) · [Interview exercise](docs/interviews/phase-7.md)

## Platform administration

The [admin overview](http://127.0.0.1:4100/admin) displays platform totals and the 20 most recent administrator permission and account status changes. The Admin link appears for verified administrators only. No account receives admin access through registration or seeding.

A trusted database operator can manage access from the repository root. These commands change the configured Atlas database. Confirm the person and account first. The signed-in user can find their full userId in [the session profile](http://127.0.0.1:4100/api/v1/auth/me). Use the full 24-character ID. Finish syncing and release any exclusive gate first.

To grant access, replace the placeholder and run the command below. The account must already be verified.

```sh
npm run admin -- grant 'ACCOUNT_ID'
```

Sign back in and select **Admin**. To remove access, run the revocation command.

```sh
npm run admin -- revoke 'ACCOUNT_ID'
```

Each change signs that account out and invalidates old reset and verification links. See the [permission model](docs/decisions/0010-admin.md) and [browser test](apps/api/e2e/admin.spec.ts).

### Manage an account

1. As a verified administrator, open **Admin → Account management**. Enter the exact account email and choose **Find account**.
2. Check the role and status. Coordinate with gate staff if the account holds an exclusive checkout. A disconnected scanner can continue until its roster expires. Suspension may prevent it from syncing and releasing the gate.
3. Select a reason and confirm **Suspend account** or **Reactivate account**. Refresh the lookup if the account changed elsewhere. Administrator accounts are protected.

Suspension blocks login and recovery and invalidates sessions. Existing tickets and event assignments remain intact. Reactivation requires a new login. See the [account status decision](docs/decisions/0011-account-status.md).

### Report and review an event

1. Sign in and open someone else’s published event. Choose **Report event**, select a category and explain the issue. Keep personal information and ticket codes out of the text. Private events require a verified invitation.
2. As an independent verified administrator, open **Admin → Event reports**. Compare the report with the current listing. **Reload reports** retrieves the latest queue.
3. Choose **Dismiss report** to leave the event unchanged. **Cancel event** requires confirmation and permanently cancels unused active tickets, clears the waitlist and preserves past admissions. Stop physical entry if scanners are offline.
4. Enter a reason, select **Record decision** and check **Review history**. The reporter and event owner cannot decide their own case. See the [moderation rules](docs/decisions/0012-reports.md).

## Monitor a live event

Sign in as the organiser and open **Organise → Live dashboard** on a published event. Keep the dashboard open while a second browser profile scans tickets. The dashboard shows registrations, check-in rate, capacity used, duplicate observations, conflicts, gate totals, the last hour of confirmed entries and eight recent observations.

Use **Export CSV** for a fresh event and gate report. Closing the scanner changes its queue to unknown. If the live connection drops, reconnecting reloads committed totals. **Refresh totals** also works when the WebSocket is unavailable but HTTP is reachable.

[Dashboard preview](docs/screenshots/analytics.png) · [Design decisions](docs/decisions/0005-operations.md) · [Interview exercises](docs/interviews/phase-6.md)

## Try online check-in

1. Reserve a seat at an event whose entry window is open. Under **My tickets**, display the QR or download the PDF. Keep both private. Anyone with a copy can present the same ID.
2. In another browser profile, sign in as the organiser. Under **Organise → Gates & volunteers**, use Main entrance or create a gate and assign a verified volunteer by email.
3. As the organiser or assigned volunteer, open the [scanner](http://127.0.0.1:4100/scanner), select the event and gate, then start the camera or paste the ticket ID. Only admit on an accepted response. If the connection drops, retry on the same screen.
4. Start a new scan with the same ticket to see a duplicate. Revoking a different active ticket blocks entry while preserving its seat and registration.

Confirmed admission requires a live API. Camera frames stay in the browser. [Mobile scanner](docs/screenshots/scanner.png) · [Session binding](docs/decisions/0002-scanning.md) · [Interview walkthrough](docs/interviews/phase-3.md)

### Move a volunteer

Under **Organise → Gates & volunteers**, stop the old scanner, sync its pending scans and sign out on that device. Choose the destination beside the volunteer and confirm **Reassign**. Selecting the same gate releases the session binding for a device change. Open **Access history** to review the last 20 changes. A second tab with stale data must review the refreshed assignment.

A disconnected scanner may keep admitting provisionally for up to 15 minutes. If pending scans cannot sync, pause entry and preserve the old browser data. See the [access decision](docs/decisions/0008-access.md).

## Rehearse an outage in Chrome

Use fictional tickets and a dedicated browser profile. **Keep browser data until the pending count reaches zero.** Clearing site data can destroy the only copy.

1. Reserve a ticket for an open event in a separate attendee profile. Keep the ID handy.
2. As organiser, open **Organise → Gates & volunteers → Enable provisional entry**. Events start online only.
3. Open the scanner, select the gate and choose **Prepare offline scanner**. Wait for the expiry time. The manifest supports installation through the browser. Use localhost or HTTPS.
4. In Chrome DevTools, select **Network → Offline**. Refresh the scanner. Enter the ticket ID and look for the amber provisional result and pending count. Reload and try again to see a local duplicate.
5. Restore connectivity with the same account signed in. Wait for **0 pending sync** and expand **Last sync** to see the ten most recent results. Use **Sync now** to retry. If access was removed, contact the organiser before trying again. Prepare a fresh roster before the next outage.

## Rehearse exclusive entry

1. Publish a fictional event. Under **Organise → Gates & volunteers**, add every gate and choose **Enable exclusive entry** before anyone books. This permanently fixes the layout and policy for that event.
2. Book a ticket. **My tickets** and the downloaded PDF show its assigned entrance. Online scans at any other gate are refused.
3. Open the assigned gate while online and choose **Check out gate**. Wait for the roster expiry time before disconnecting. One browser profile can hold one exclusive roster. Other scanners cannot check out or admit online at the same gate.
4. Go offline in Chrome and scan the ticket. Reconnect, wait for **0 pending sync**, then choose **Release gate** on that scanner before signing out. Retry release after a dropped reply. A replacement scanner receives a fresh roster excluding confirmed tickets.

**Hold entry if release fails.** An activated checkout remains locked after its 15-minute scanning window. A lost device, deleted storage or conflicting observations can close the lane. Keep the original browser data. See the [protocol and limits](docs/decisions/0009-exclusive.md).

## Reproduce a conflict

For an event with provisional entry enabled, prepare two separate browser profiles as the event owner. Disconnect both, present the same fictional ticket in A then B, reconnect B and wait for confirmation before reconnecting A. For an unused ticket in an open event, B wins the server claim. A reports a duplicate conflict. In **Organise → Conflict review**, refresh the report and mark the incident reviewed. Both observations remain recorded. Reviewing a conflict leaves the confirmed count unchanged.

The server checks permissions and ticket validity again during upload. A closed event, revoked ticket, policy change or missing roster evidence can require review. Older Phase 4 rosters have no server receipt. [Reconciliation decisions](docs/decisions/0004-reconciliation.md) · [Interview questions](docs/interviews/phase-5.md)

The scanner uses browser connectivity events. A slow or unreachable API while the browser reports online can leave a request unresolved. Hold entry and retry that request. Disconnected scanners cannot see one another's admissions or later cancellations. [Design choices](docs/decisions/0003-offline.md) · [Interview exercises](docs/interviews/phase-4.md)

## Verification and delivery

The [performance workflow](.github/workflows/performance.yml) runs only against synthetic data in CI. Each stage checks 120 registrations, 120 scan attempts and one 20-item sync. At ten clients registration p95 measured 387.40 ms before pacing and 62.82 ms afterward. Median latency increased. See the [raw artifact links and limitations](docs/verification/performance.md).

The [CI workflow](.github/workflows/ci.yml) runs automated checks, a replica outage and restore drill, and an isolated Docker image smoke test. Successful main builds include a short-lived release archive. [Release instructions](docs/release.md) cover HTTPS, rollback and incident handling.

## Start the web application

The development server keeps the web shell available during initial Atlas connection failures and retries every 30 seconds. Check [readiness](http://127.0.0.1:4100/api/v1/health/ready) before using any data feature. For TLS alerts check cluster availability and the current client network in [Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/). Keep TLS verification on. Never print the connection string.

If Safari displays a blank tab after a server update, reload the page. Preserve site data while scans are pending. GateGrid omits the HTTPS upgrade directive only on non-production HTTP loopback origins. See [Helmet’s Safari guidance](https://helmet.js.org/#content-security-policy).

Use Node 22.18+ in the 22.x line or Node 24. The running application uses MongoDB Atlas exclusively. Docker supports isolated CI tests and optional release packaging. The browser and API still run on your machine.

Create a private `.env` from `.env.example` if missing. Set `MONGODB_URI` to your Atlas SRV connection string with a database user and password. Allow the API host in Atlas network access. The API selects `gategrid` when the database name is omitted and rejects other database names, local addresses and disabled TLS. Never place the URI in frontend code, screenshots, commits or logs. Restart the server after credential changes.

```sh
npm ci --cache .local/npm-cache
npm run build
npm run dev
```

Open [GateGrid on 127.0.0.1](http://127.0.0.1:4100/). Use this exact origin for browser writes. To populate a fresh database, follow the optional seed instructions below. For frontend changes run `npm run web:watch` in a second terminal and refresh the browser.

## Rehearse private events and recovery

1. Sign in as the seeded organiser. Open **Organise → Create event**, select Private and enter up to 50 comma-separated test addresses. Save a full draft or publish immediately. Edit a draft to publish it. Use **Copy link** and give that URL to your test attendee manually.
2. In a separate browser profile sign up with an invited address. Select **My tickets → Send verification link**. Open the newest message for that address under `.local/mail/` in the project root. Paste the entire link in the same signed-in browser, confirm, then reopen the invitation and reserve.
3. Edit capacity from Organise. Once anyone books, dates and visibility stay fixed and invitations can only be added. Cancellation is permanent. It closes registration and invalidates unused tickets while preserving the attendance history.
4. For recovery choose **Sign in → Forgot password?** and use the most recent reset message. Resetting signs out existing sessions. If you change the seeded organiser password, update the ignored local seed value to match before reseeding.

Links expire after 15 minutes. Development writes private test messages to disk. Anyone with access to the mailbox can use a reset link. Keep it local and remove old messages when finished. No real email is sent. The production mail provider remains unconfigured.

## Optional isolated test environment

Use Node.js 22.18+ within 22.x or Node.js 24.x, npm, and either MongoDB 8 with `mongod` on PATH or Docker Compose. Run commands in the repository root. A separate MongoDB installation is unnecessary with Compose.

```sh
npm ci --cache .local/npm-cache
npm run demo
```

The second command uses a temporary native replica and loopback HTTP server. For a Docker-only machine use this sequence instead after installation.

```sh
docker compose up -d --wait mongo
GATEGRID_TEST_COMPOSE=1 npm run demo
GATEGRID_TEST_COMPOSE=1 npm run check
docker compose down
```

[Recorded local demonstration](docs/verification/phase-1.json) · [Test source](apps/api/tests/demo.test.ts)

| Step                                                               | Recorded result                                     |
| ------------------------------------------------------------------ | --------------------------------------------------- |
| Create a three-seat event and register two people                  | Two valid tickets and one remaining seat            |
| Send 50 concurrent HTTP reservations with different users and keys | One created, 49 sold out                            |
| Inspect MongoDB after a registration replay                        | Three registrations, three tickets, zero seats left |
| Scan the same ticket from two authorised clients                   | One accepted, one duplicate, two observations       |
| Replay the accepted request                                        | Same decision, one confirmed before and after       |

The demo signs up and logs in the first two attendees. It provisions the 50 contenders, owner and volunteer with synthetic accounts and real server-side sessions so the race measures reservations independently of password hashing. This is a correctness test on one local replica. It establishes no throughput or physical gate guarantee. Each demo saves sanitised responses to `.local/demo.json`.

## Optional sample data for a fresh Atlas development database

Skip seeding an existing migrated database. For a new development database only, set `SEED_ORGANISER_PASSWORD` in the ignored file and run the following explicit write.

```sh
GATEGRID_SEED_ATLAS=1 npm run seed
```

The seed creates `organiser@gategrid.example`, a fictional Gwalior Tech Summit lasting 24 hours, two registered attendees and six additional fictional listings. Reruns reuse the open sample and verify the original password. The seed refuses to promote existing accounts and requires explicit development opt-in. You can omit seeding entirely for the automated demo.

```sh
curl -i http://127.0.0.1:4100/api/v1/health/live
curl -i http://127.0.0.1:4100/api/v1/health/ready
```

For a compiled run use `npm run build` then `npm start` instead of the watcher. Stop Node with Ctrl+C. Health is public. All protected routes use a session cookie. Import [OpenAPI](docs/api/openapi.yaml) in Postman or use [the HTTP collection](docs/api/gategrid.http). Set example event windows to include the demonstration time.

| Setting                 | Purpose                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| NODE_ENV                | development by default. Production also requires an explicit database URI and HTTPS origin |
| PORT                    | API on 127.0.0.1, defaults to 4100                                                         |
| APP_ORIGIN              | Exact same-origin browser scheme, host and port. Defaults to http://127.0.0.1:4100         |
| MONGODB_URI             | Required Atlas SRV connection for the gategrid database. No fallback                       |
| SEED_ORGANISER_PASSWORD | Optional seed input only. Use 15–128 characters, preferably random                         |
| GATEGRID_TEST_COMPOSE   | Set to 1 in the shell to run tests against the local Compose replica                       |

## How it works

- Express 5 routes under `/api/v1` attach request IDs, enforce JSON, validate unsafe requests and delegate to feature services. Public registration creates attendees. An organiser can create events. Each owner can appoint volunteers and inspect summaries.
- A conditional write decrements a positive seat count. A transaction commits both dependent records with the decrement. An event-scoped idempotency key and a separate attendee index prevent retry and double-booking errors.
- A ticket has one opaque UUID. Each physical scan has a different UUID. A transaction claims the ticket and writes the observation. A distinct repeat is recorded as a duplicate. A matching retry returns the original decision. The owner summary counts checked-in tickets using a consistent snapshot.
- A server commit determines the canonical observation. An offline device cannot establish another device’s latest state during a partition. Provisional admissions reconcile on the server.

## Stack and navigation

| Area                    | What to read                                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript and Node API | [App factory](apps/api/src/app.ts), [startup and shutdown](apps/api/src/server.ts)                                                                                          |
| Auth and validation     | [Session service](apps/api/src/features/auth/service.ts), Zod, cookie, Helmet, express-rate-limit and Pino                                                                  |
| MongoDB and Mongoose    | [Schema, indexes and examples](docs/database/dictionary.md), [reservation](apps/api/src/features/registrations/service.ts), [claim](apps/api/src/features/scans/service.ts) |
| Design                  | [Ten diagrams](docs/architecture/flows.md), [decisions and alternatives](docs/decisions/0001-online-core.md)                                                                |
| Learning                | [Foundation](docs/interviews/phase-0.md), [concurrency and interview questions](docs/interviews/phase-1.md)                                                                 |
| Project records         | [Progress](PROGRESS.md), [changelog](CHANGELOG.md), [roadmap](ROADMAP.md), [contributor instructions](AGENTS.md)                                                            |

## Verify a change

Integration tests and the browser suite use disposable databases, never the configured Atlas URI. GitHub Actions runs the complete suite on its own runner. Local browser tests require Chrome and the test replica on port 27018.

```sh
npm run check
npm test -- --reporter=verbose
npm run e2e
docker compose config -q
```

The check runs Prettier, ESLint, strict TypeScript, build and Vitest/Supertest. Tests create isolated random databases and remove only those after use. Native tests share one temporary replica set per run and isolate each test file in a separate database. [GitHub Actions](.github/workflows/ci.yml) uses Compose. The rollback test deliberately rejects an insert in its isolated database. For a missing binary, use the Docker path. For an npm cache permission error, use the project-local cache shown above. A readiness failure means the connection or writable replica needs attention.

## Boundaries

This prototype supports one general ticket per account per event and no re-entry. Production email, organiser onboarding, physical device verification, multi-server live updates and deployment hardening remain unfinished. The API requires Atlas connectivity. Use dedicated database permissions, restrict network access and rotate exposed credentials. Offline scanning still uses browser storage for provisional observations. The in-memory IP limiter and hot capacity counter need measurement before a campus rollout. No real event should rely solely on this prototype.
