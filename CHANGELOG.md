# Changelog

## Unreleased

- Added a printable interview guide and revision sheet with source links and benchmark limitations.

- Added an optional Driver.js walkthrough with a first-visit invitation, replay from navigation, keyboard controls, dark mode and reduced motion support.

- Added controlled registration, scanning and sync measurements, bounded per-event pacing and a direct database race test.
- Added keyboard skip navigation, visible focus, reduced motion and a narrow-screen browser check.
- Added non-root Docker packaging, CI image verification, a database outage and restore drill, and release and portfolio guides.
- Development serves the interface during initial Atlas outages and retries connection without a local database fallback.

- Added event reports, independent review, dismissal, transactional cancellation and paginated review history.

- Added exact-email account lookup, suspension and reactivation, gate warnings and administrator-attributed status history.

- Added a protected platform overview, administrator access history and a grant or revoke command for verified accounts.

- Added exclusive gate routing on passes and PDFs, one offline checkout per gate, durable activation and checked scanner handoff.

- Volunteer reassignment now requires explicit confirmation and a current revision. Duplicate email assignment returns 409. Owners can review recent access changes.

- Added persistent promotion alerts to My tickets, recipient-only acknowledgement, private development mail previews and an optional BullMQ delivery worker.

### Phase 7 · Waitlist

- Added join, position, leave, organiser counts, expiry and automatic ticket issuance when capacity increases.

- Required Atlas for runtime and opt-in development seeding. Removed local runtime defaults and separated test fixture configuration from database credentials.

### Phase 6 · Live operations

- Added event dashboards, a rolling attendance timeline, scanner status, in-app notifications and event and gate CSV exports.
- Added authenticated Socket.IO updates and periodic snapshot recovery. IndexedDB version 3 indexes pending items by operator and event.

- Fixed a blank page in Safari when local HTTP scripts and styles were upgraded to HTTPS.

### Phase 5 · Reconciliation

- Added scoped batch uploads, persisted acknowledgements, foreground and connection recovery, retry with jitter and manual sync.
- Added roster receipts and an owner-only conflict report with review history. Kept attendance decisions immutable. Older snapshots without receipts require review.

### Phase 4 · Local durability

- Added owner opt-in for provisional entry, session-limited roster snapshots and a scanner service worker.
- Added Dexie storage for local ticket checks, pending counts and atomic provisional admissions. Reconnection locks the roster and preserves the queue for Phase 5.

### Phase 3 · Online gate operations

- Added QR tickets, browser-generated PDFs, camera and manual scanning with same-request retries.
- Added event gates, verified volunteer assignment, session leases, removal and active ticket revocation. Older scan requests default to Main entrance.

### Phase 2 · Event management and recovery

- Added drafts, verified invitation lists, owner edits, stale-write rejection and cancellation with preserved attendance.
- Added short-lived verification and password reset links, a local mailbox, session invalidation and two Chrome journeys.

### Phase 2 · Online event portal

- Added the responsive React portal, local themes, discovery, signup, login, ticket history and an organiser publication dashboard.
- Added event summaries for the public catalogue, scoped account data, seven fictional event samples and browser tests in CI.

### Phase 1 · Online ticketing

- Added scrypt password storage, revocable cookie sessions, event ownership and volunteer-scoped scanning.
- Coupled capacity reservation, registration and ticket issuance in a transaction. Added stable event and booking keys.
- Preserved accepted, duplicate and rejected scan observations with safe retries and an owner-only summary.
- Added local synthetic seeding, a reproducible 50-client race, failure injection, sanitized evidence, API examples and interview notes.

### Phase 0 · Foundation

- Established a strict TypeScript npm workspace, formatting, linting, a compiled server entry point and GitHub Actions.
- Added replica set helpers for native MongoDB and Docker Compose, validated environment settings, structured logging, health checks and graceful shutdown.
- Documented the architecture, data model, roadmap and engineering conventions.
