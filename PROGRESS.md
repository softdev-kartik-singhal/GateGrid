# GateGrid progress

## Interview preparation

Added a [build and interview guide](docs/GateGrid-Interview-Guide.md) covering milestones, code paths, performance evidence, demo rehearsal and interview questions.

## First-visit onboarding

- Added Driver.js 1.14.0 for optional guided highlights. Explore, My tickets and Organise invite first-time visitors. Take tour is always available in the navigation. The walkthrough loads on request, skips absent controls, adapts to roles and honours reduced motion.
- Local formatting, lint, strict types and build passed. Headless Chrome checks at 360 and 1280 pixels covered guest and simulated organiser/admin controls, dark mode, completion, Escape, replay and persistence. [CI on 76a204f](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/52365136087) passed including the mobile walkthrough with a populated event list and the release package smoke test.
- The Mac still returned 503 for Atlas readiness. The tour works with available controls while listings are unavailable. The first-visit flag is browser-specific.

## Phases 8 and 9 · Portfolio release candidate

- [Performance report](docs/verification/performance.md) records the baseline and paced runs, raw artifact links, timings, CPU and memory. Ten-client registration p95 measured 387.40 ms before and 62.82 ms after pacing. Median increased. No duplicate canonical admissions occurred across the six stages.
- [Application CI](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/52358511409) passed on a3b226a, including build, types, lint, backend and browser suites, direct writer race, keyboard navigation, narrow layout, disposable database outage and restore, non-root image build and smoke tests. See the [delivery decision](docs/decisions/0013-delivery.md), [runbook](docs/release.md) and [portfolio kit](docs/portfolio.md).
- Local verification on the Mac found a TLS alert from all three Atlas hosts. Development keeps the interface available while retrying every 30 seconds. At last check the frontend returned 200, Chrome rendered the warning at 390 px without horizontal overflow, and readiness returned 503. No live database fallback, public deployment or paid resources were added.
- Before live use, restore authorised Atlas connectivity and rotate previously exposed credentials. Verify on two physical phones over HTTPS, configure outbound mail, validate trusted proxy limits and rehearse an Atlas restore. No statement of production capacity or accessibility certification is implied.

## Phase 7 · Event reporting and moderation

- Signed-in users can report visible published events once per revision. An independent verified administrator can dismiss a report or permanently cancel the event. Review history records decisions and reasons. See the [design](docs/decisions/0012-reports.md) and [interview exercises](docs/interviews/phase-7.md).
- Formatting, lint, types and build passed locally. OpenAPI parsed with 39 paths. Atlas readiness passed and anonymous queue access returned 401. [CI on 462169c](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50777887209) passed API and browser tests covering private access, duplicate reports, reviewer conflicts, stale revisions, competing cancellations, preserved admissions, confirmation dismissal and review history. No live events were modified.
- Review requires a separate administrator. Report retention, abuse handling and physical-device rehearsal remain open. Next work is Phase 8 performance measurement on synthetic workloads.

## Phase 7 · Account suspension and reactivation

- Verified administrators can find an account by exact email, review gate checkout warnings, select a reason and confirm a versioned status change. Administrator accounts are protected. Each change clears sessions and recovery links and records the acting administrator. Tickets, assignments and offline observations remain intact. See the [decision](docs/decisions/0011-account-status.md) and [interview exercises](docs/interviews/phase-7.md).
- Formatting, lint, strict types and build passed locally. Atlas readiness returned ready and anonymous account lookup returned 401. OpenAPI parsed with 36 paths. [CI on b73492f](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50764019833) passed backend and browser tests including competing suspensions, protected accounts, recovery links, scanner access, fresh login after reactivation and confirmation cancellation. No live account status was changed.
- Disconnected devices may continue to scan until expiry. A suspended operator cannot sync or release a gate. Reported-event moderation, performance tests and deployment work remain pending.

## Phase 7 · Platform overview and access management

- Added a read-only administrator dashboard, snapshot totals and the latest 20 changes to administrator access. The operator CLI can grant verified accounts access or revoke it, invalidating sessions and links atomically. No live account privileges were changed. See the [decision](docs/decisions/0010-admin.md) and [interview exercises](docs/interviews/phase-7.md).
- Formatting, lint, types and build passed locally. The API returned ready against Atlas, the admin page loaded and an anonymous overview request returned 401. OpenAPI parsed with 34 paths. [CI on a06d3c1](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50760605571) passed the backend and browser suites, including concurrent grants, event ownership boundaries, mobile layout, reload and revocation.
- The audit source identifies the CLI only. Full platform user management, account suspension, reported-event moderation, human operator attribution and performance testing remain pending.

## Phase 7 · Exclusive offline gates

- Added opt-in fixed gate routing before booking, gate labels on passes and PDFs, two-step checkout, conflict checks and explicit synced release. See the [design](docs/decisions/0009-exclusive.md) and [interview notes](docs/interviews/phase-7.md).
- Local format, lint, types, build and Atlas readiness passed. OpenAPI parsed with 33 paths. [CI on 1b176b1](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50758797508) passed backend and Chrome tests including competing checkout, abandoned reservation, wrong gate, replay, offline reload, lost release response and two-profile provisional sync. PDF layout and physical devices have not been manually checked.
- Activated lanes can stay closed after device loss, a rejected scan or storage deletion. The browser count assumes a cooperating client. Exclusive writes contend on the event. Load testing, operational recovery and administrative audit coverage remain open.

## Phase 7 · Volunteer reassignment and access history

- Owners can explicitly move volunteers or release a binding at the same gate. Revision checks protect against stale removals and moves. The owner’s team view shows the last 20 committed changes. See the [decision](docs/decisions/0008-access.md) and [interview notes](docs/interviews/phase-7.md).
- Local format, lint, types, build and Atlas readiness passed. [CI run 24](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50756131817) passed the API race and browser suites, including volunteer gate changes, removal, history and two-profile sync. The OpenAPI document parsed with 31 paths.
- This covers online assignments. Unexpired provisional rosters remain usable offline. Next work includes exclusive ticket partitions, controlled offline handoff and wider administrative audit coverage.

## Phase 7 · Promotion notifications

- My tickets checks for private unread promotion alerts every 30 seconds. The ticket transaction also creates a durable preview job. Development writes a private file directly or through BullMQ with the ioredis driver. No outbound mail or hosted Redis has been configured.
- Formatting, lint, strict types, build and Atlas readiness passed locally. The initial CI queue test exposed a missing optional Redis driver. The browser suite exercises a real promotion with disposable Redis in CI. See the [delivery design](docs/decisions/0007-notifications.md) and [interview notes](docs/interviews/phase-7.md).
- Next work covers exclusive gate partitions and audit controls. Bulk promotion performance remains unmeasured.

## Phase 7 · Waitlist and automatic promotion

- Attendees can join a full event, inspect their position and leave. Capacity increases automatically issue tickets in queue order. Expiry follows registration close. Revocation preserves the seat. No new services or dependencies.
- Formatting, lint, strict types and build passed locally. GitHub Actions passed API and browser checks on isolated databases, including duplicate joins, concurrent edits, stale withdrawals, cancellation and QR ticket issuance after promotion. Atlas readiness passed without running test writes on the live database.
- See [the decision](docs/decisions/0006-waitlist.md) and [interview notes](docs/interviews/phase-7.md).

## Atlas cutover

- Runtime configuration now requires a MongoDB Atlas SRV URI and the gategrid database. Local connection fallback and the persistent local launcher were removed. Isolated CI databases remain independent. Browser storage still protects provisional offline scans.
- Migrated application records into an empty destination transactionally, compared the filtered records before and after commit and excluded sessions, temporary scanner state, verification and recovery links. The old volume is preserved and stopped.
- Verified API readiness, existing organiser authentication, event listing, attendance report and logout with the local database stopped. Reauthenticate after migration. Do not rerun the seed to restore accounts.

## Phase 6 · Live operations

- Added the owner-only live dashboard, rolling one-hour timeline, registration and attendance metrics, gate breakdown, recent scans, scanner last-seen and event queue estimates, in-page notifications and CSV export. See the [preview](docs/screenshots/analytics.png), [design](docs/decisions/0005-operations.md) and [interview guide](docs/interviews/phase-6.md).
- Socket.IO and socket.io-client share the existing HTTP server and browser session. Successful writes signal a refetch. MongoDB remains authoritative. Dexie version 3 adds an operator and event index to the pending queue.
- Clean installation, Compose validation, formatting, lint, types, build and 29 backend tests passed. Nine browser journeys passed together and the added migration check passed separately. A test that selected the only link on a card now selects the event by name. The local watcher needed a restart after npm ci.
- Two Chrome profiles verified changes during disconnection, recovery, stale queue masking, download and 390px layout. API checks covered report access, replay, old scans and escaped gate names. Socket tests covered cross-origin, unauthenticated and unassigned clients. The migration preserved both queued items from two events.
- A session can span tabs. Telemetry can lag. Multi-process delivery, high-volume performance and physical device behaviour remain unverified. Phase 7 will address advanced operations including waitlists and exclusive partitions.

## Safari compatibility

A temporary macOS WebKit view reproduced the blank page on 127.0.0.1. Both JavaScript and CSS failed. Omitting the CSP upgrade directive for local development HTTP restored seven event cards with no resource errors. Header coverage checks loopback HTTP, local HTTPS and non-loopback HTTP.

## Phase 5 · Synchronisation and conflict review

- Added operator-scoped uploads in groups of up to 20. Launch, network recovery, foregrounding and manual retry drain the queue. Local acknowledgements and outbox deletions commit together. Owners can inspect open and reviewed conflicts, linked admission IDs, gates and counts.
- MongoDB stores issued roster evidence with a seven-day TTL after expiry. Provisional observations missing evidence become reviewable conflicts. Reconciliation checks current permissions and ticket eligibility. Removed operators retain pending data until access is restored. [Design](docs/decisions/0004-reconciliation.md) · [Interview exercise](docs/interviews/phase-5.md)
- No new dependencies. The organiser route loads separately after the initial bundle reached Vite's size warning. The build measured 487.77 kB minified for the main JavaScript file. The report reads counts on demand and pages through 20 incidents at a time.
- Local checks passed formatting, lint, type checking, build, 26 tests and seven Chrome journeys. Two browser profiles admitted the same fictional ticket provisionally. The second profile synced first and retried after losing a committed response. The other kept a refused item across a reload and recovered by manual retry. MongoDB stored two observations, one admission and one conflict. Owner review left the admission intact.
- The combined browser suite initially exceeded the login limiter. Separate disposable test servers and databases now isolate sync tests without changing the production limiter. The GitHub Chrome run exposed an ambiguous sign-in selector during password recovery. Playwright now annotates failed checks and selects the navigation link by role. YAML parsing, Compose validation and the running API readiness probe passed.
- Physical phones and large queues remain untested. Simultaneous disconnected entry can still admit two people. Local history remains on disk, and a closed app cannot keep uploading. Phase 6 will add live dashboard updates and device health.

## Phase 4 · Provisional offline check-in

- Added an opt-in policy and a gate roster limited to 15 minutes and 5,000 eligible tickets. The scanner now has a manifest, static cache and Dexie transaction for local usage, observation history and pending sync. See [decisions](docs/decisions/0003-offline.md) and [interview notes](docs/interviews/phase-4.md).
- Local npm run check passed with 23 tests in nine files. All six Chrome journeys passed. Docker Compose configuration and YAML parsing passed. A synthetic outbox failure rolled back all three writes. Successful local admission left exactly one record in each store, persisted across reload and blocked repeats across tabs and after reconnect. MongoDB still showed an active ticket.
- Fixed lost offline access during reload by deferring offline session queries and checking reachability before clearing access on recovery. Chrome simulated missing roster data and expiry, checked the 390px layout and confirmed that the static cache excludes API traffic.
- Phone installation, a full OS restart, actual browser eviction and cross-device reconciliation remain untested. Cleared browser data can permanently lose pending scans. Use fictional rehearsals only. Phase 5 will handle idempotent upload, recovery and conflict review.

## Phase 3 · Online tickets and gate operations

- Added QR passes, local PDF export, manual and camera input, owner gate management, volunteer session binding and individual revocation. See [design](docs/decisions/0002-scanning.md) and [interview exercises](docs/interviews/phase-3.md).
- npm run check passed with 22 tests. All five Chrome journeys passed with npm run e2e. Two competing volunteer sessions produced one success and one refusal. Tests also cover revocation races, gate mismatches and removal.
- Chrome decoded the rendered QR through a simulated camera stream. Dropping a committed reply and retrying preserved one admission. A new manual attempt produced a duplicate. Verified a one-page PDF and 390px layouts. Fixed canvas type narrowing and gave the gate selector an explicit accessible name during testing.
- Physical cameras, printed passes and offline admissions remain unverified. Phase 4 will add durable local storage, expiring rosters and atomic observation, used marker and outbox writes.

**Phase 2 · Online event management and local account recovery verified.** See [the README](README.md) for setup.

- React, Vite, Tailwind, React Router, TanStack Query, React Hook Form, Lucide and locally served Inter power the responsive event catalogue, filters, sign-in and signup, event details, attendee ticket list and organiser publication and count views. Theme preference is local. Sessions remain HttpOnly.
- Express serves the built web app, including deep links. Public listings expose allowlisted fields. Authenticated lookups derive ownership and ticket scope from the session. The demo seed creates seven fictional events.
- Verification passed formatting, linting, strict types, build, all 16 Vitest tests and both Playwright journeys. Chrome tested 390px mobile signup and ticket persistence, logout, organiser publication, attendance counts and dark theme persistence. Screenshots cover 390px and 1280px widths. These are emulated viewports.
- Fixed the Inter CSS import, used visible page readiness in Chrome, and disambiguated a Playwright link from an identical heading. See [Phase 2 notes](docs/interviews/phase-2.md).
- Added owner edits with revision checks, full drafts, private invitations, publication and irreversible cancellation with confirmation. Verification and reset links go to a private development mailbox. Production delivery is disabled. No new runtime packages.
- Current verification passed all 20 Vitest tests across seven files, format, lint, type checks and build. Four Chrome journeys passed including a separate invited browser and account recovery. The mailbox writer was checked in a temporary directory. Playwright captured test links in memory. Fixed ambiguous cancellation selectors and waited for the recovery page before filling its input.
- Current choices include a 50-address limit, manual link sharing and fixed dates and visibility after a booking. Older events default to public and published. Offline admission is still unavailable.

The initial workspace was empty. The supplied source was the complete nine-page GateGrid Guide PDF and Kartik's detailed implementation brief. The numbered roadmap follows the brief. No Markdown guide was supplied. All rehearsal data is synthetic.

## Phase 0 · Project foundation

- Built an npm workspace, strict TypeScript, linting, formatting, validated configuration, local replica helpers, CI, structured HTTP handling, liveness, readiness and shutdown.
- [Decisions](docs/decisions/0001-online-core.md) compare the monolith, session model and concurrency design against alternatives. [Architecture](docs/architecture/flows.md) distinguishes current and future workflows.
- Verified the three original foundation tests and compiled the API. Use `npm test -- apps/api/tests/health.test.ts` to isolate them. Liveness probes Node. Readiness checks for a writable MongoDB primary.
- Suggested foundation commit subject — `chore: establish GateGrid workspace and replica-set health checks`. [Interview notes](docs/interviews/phase-0.md).
- Next milestone was the online transaction workflow below.

## Phase 1 · Online backend

- Implemented attendee signup, login, logout, expiring sessions, organiser-only event creation, event-scoped volunteer grants, an owner summary, atomic registration and ticket creation, online admission, rejection reasons, duplicate observations and key replay protection.
- [HTTP routes](apps/api/src/features/events/routes.ts) call session and input validation, then [reservation](apps/api/src/features/registrations/service.ts) or [admission](apps/api/src/features/scans/service.ts) services. Conditional writes and independent unique indexes backstop the transaction boundaries.
- The [seed](apps/api/scripts/sample.ts) provisions a private local rehearsal. The [demo](apps/api/tests/demo.test.ts) uses a separate temporary database. [Sanitised observations](docs/verification/phase-1.json) contain all 50 reservation response codes and the two scan responses plus replay.
- Suggested and used implementation commit subject — `feat(api): implement transactional ticketing and idempotent online admission`. [Interview notes](docs/interviews/phase-1.md).

## Files and dependencies

| Location                                     | Responsibility                                                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Root configs, package manifests and lockfile | npm workspaces, TypeScript 6 within the installed typescript-eslint peer range, tsx development runner, ESLint, Prettier and type declarations  |
| apps/api/src                                 | Express routing, Zod validation, Mongoose models and replica transactions, cookie parsing, Helmet headers, express-rate-limit and Pino metadata |
| apps/api/scripts and docker-compose.yml      | Native replica, persistent Compose alternative and guarded seed                                                                                 |
| apps/api/tests and .github/workflows         | Vitest assertions, Supertest HTTP clients and CI using the Compose replica                                                                      |
| docs, AGENTS, README, CHANGELOG, ROADMAP     | Reference contracts, diagrams, decisions, interviews, project rules, setup and sequencing                                                       |

## Verification record

| Check                                                                                                           | Observed                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local install                                                                                                   | Node 22.18.0, npm 10.9.3, clean lockfile install from project cache, macOS arm64                                                                                                                                                                                                |
| `npm run check`                                                                                                 | Formatting, ESLint, strict type checking, production build and 15 tests across five files passed on native MongoDB 8.0.13                                                                                                                                                       |
| `docker compose config -q` and Compose startup                                                                  | Valid, replica became healthy. All 15 tests passed with `GATEGRID_TEST_COMPOSE=1`                                                                                                                                                                                               |
| [Remote CI for the implementation](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/50630305537) | Passed on GitHub Actions                                                                                                                                                                                                                                                        |
| `npm run demo`                                                                                                  | Two valid tickets before the burst. 50 concurrent reservations yielded one 201 and 49 sold-out 409 responses. Persisted three registrations, three tickets and zero seats. Two distinct observations yielded one accepted and one duplicate. Attendance stayed one after replay |
| Rollback                                                                                                        | Rejecting ticket insertion restored the seat and removed the incomplete registration. Rejecting scan insertion restored the unused ticket. Both retries then succeeded                                                                                                          |
| Compiled server smoke test                                                                                      | Temporary native replica, CLI seed, login, live and ready, owner summary with two booked and one free, clean API and database shutdown                                                                                                                                          |
| Contract                                                                                                        | Ten documented paths, YAML parsed and internal references resolved. The REST Client file was not exercised inside the editor                                                                                                                                                    |

### Problems resolved

The default npm cache contained root-owned entries. Used a project-local cache. The native MongoDB client initially timed out and reused a closed topology. It now explicitly connects, checks the process ID and waits for a primary. Strict types caught optional fixture IDs and a potentially missing canonical claim. Tests and service code now check those cases. Docker Desktop was initially stopped. Started it, verified the separate Compose project, then removed the temporary test container and its volume.

A later rerun under high machine load timed out while five separate native MongoDB processes were starting. The test harness now shares a single temporary replica set across separate per-suite databases and limits Vitest to two workers. The 50 concurrent HTTP clients remain unchanged. All 15 tests passed after the change.

## Phase 1 historical limits

These are synthetic HTTP clients on a local server. No two-phone, browser, offline, load, failover or real-entry claim has been validated. The server recognises revoked and cancelled tickets using test fixtures. No management endpoints change those states yet. Review account ownership and recovery, retention, shared IP limits, hot event contention, device provisioning and a manual fallback before release.
