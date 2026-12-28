# MongoDB data dictionary

[Relationship diagram](../architecture/flows.md#2-relationships) · [Development seed](../../apps/api/scripts/sample.ts)

All documents have a generated ObjectId `_id` with a unique index. All listed fields are required unless marked nullable. References are ObjectIds unless specified. Dates are BSON dates stored in UTC. Users, events, memberships, registrations and tickets also have Mongoose-managed `createdAt` and `updatedAt` dates. The REST boundary verifies UUIDv4 values, times, inputs and roles. MongoDB enforces unique indexes. Mongoose validates document shapes. Direct writes bypass application rules.

| Collection and purpose           | Fields and constraints                                                                                                                                                                                                  | Indexes and reads                                                                                                                 | Retention                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| users · account                  | email string normalized, max 254. passwordHash string with version, salt and derived value, excluded from normal queries. role enum attendee or organiser                                                               | unique email for login. ID for per-request role                                                                                   | Until account closure and agreed anonymisation                                  |
| sessions · revocable login       | user → users, digest string SHA-256 hex, expiresAt date                                                                                                                                                                 | unique digest for auth, user for revocation, TTL expiresAt with zero offset                                                       | Eight hours, immediate logout deletion. Expiry check precedes TTL cleanup       |
| events · capacity authority      | owner → users, key UUID string, name 1–120, capacity integer 1–1,000,000, remaining integer 0..capacity by service, opensAt < closesAt dates, policy online_only or provisional                                         | unique (owner,key) for create replay. ID and conditional predicates for reservation                                               | Through event and dispute window                                                |
| memberships · event access       | event → events, user → users, role volunteer, gateId string, optional client → sessions and boundUntil date                                                                                                             | unique (event,user) for assignment and permission, user for scanner discovery                                                     | Until removal. Four-hour binding resets on reassignment                         |
| registrations · booking identity | event → events, attendee → users, key UUID string                                                                                                                                                                       | unique (event,key) for retries and (event,attendee) for one booking                                                               | Keep through retries and ticket dispute window                                  |
| tickets · entitlement            | event → events, registration → registrations, ticketId UUID string, category general, validFrom and validUntil dates, status active, checked_in, revoked or cancelled, acceptedScanId nullable UUID string → event scan | unique ticketId and unique registration. (event,status) for attendance. Unique (event,acceptedScanId) for string claims only      | Keep through scan reconciliation and disputes                                   |
| scans · immutable observation    | event → events, scanId and ticketId UUID strings, operator → users, client → sessions as historical ID, capturedAt and receivedAt dates, decision enum, canonical nullable UUID string → same event scan                | unique (event,scanId) for replay. Unique (event,ticketId) filtered to accepted decisions. (event,receivedAt descending) for audit | Retain through dispute and retry horizon. Never purge live idempotency evidence |

Sessions, stations and roster receipts have TTL indexes. Other retention periods are proposed and require an organiser policy before real data. Tests use disposable databases. Use synthetic data only.

## Phase 7 · Notifications

Notices store required registration, event and attendee ObjectIds. Unique registration enforces one notice per promotion. createdAt is a server date and optional readAt records the first acknowledgement. The attendee, readAt and descending createdAt index serves the unread list. The preview, due index serves delivery. Preview state is pending, written, skipped or failed. Attempts is numeric and due is a server date. Records have no automatic deletion. Protect previews and define a retention period before production mail rollout.

## Phase 7 · Waitlist

Events increment the integer waitSequence to allocate queue positions. Waiting documents store required event and attendee ObjectIds, integer sequence and expiresAt date. Unique indexes on (attendee, event) and (event, sequence) support membership lookup and ordered selection. The expiresAt TTL index deletes closed entries asynchronously. Reads exclude expired entries immediately. Promotion, withdrawal and event cancellation remove entries.

## Phase 6 · Scanner health

**stations** stores event and client (event and session ObjectIds), gateId (string), lastSeen (server date), optional connection (Socket.IO ID) and nullable pending count (integer from zero to one million). The unique event and client index supports session upserts. The lastSeen TTL index expires reports after 24 hours. Analytics excludes older rows even before cleanup and masks counts after 45 seconds. Responses expose a short station label without connection or login identifiers.

The IndexedDB version 3 upgrade populates outbox eventId from each saved observation, preserving existing scan IDs. The compound operator and eventId index supports local queue counts.

## Phase 5 · Synchronisation

- **rosterreceipts** store required rosterId (unique UUID), operator and event references (ObjectId), gateId (string), issued and expires (dates), and the snapshot fingerprint array (hex strings). Lookup by rosterId checks the scope, capture window and fingerprint. A TTL index on expires schedules deletion seven days after expiry.
- **scans** optionally store rosterId for offline uploads. The decision enum adds unverified and policy_changed. Online observations omit rosterId. Existing unique constraints apply to both paths.
- **conflicts** reference one scan by the required, unique pair event (ObjectId) and scanId (UUID string). Optional reviewer (user ObjectId) and reviewedAt (date) record the first owner review. The index on event, reviewedAt and descending _id supports open-first pagination. Retain with the observation through the dispute period. No automatic deletion.
- **acknowledgements** in IndexedDB use scanId as primary key. Each row holds operator, eventId, gateId, decision, nullable canonical ID and local acknowledgement time in milliseconds. The operator and time index supports recent history. Acknowledging an item removes its outbox entry in the same transaction.

## Browser data

IndexedDB database `gategrid` version 3 is local to the browser profile and origin. Dexie manages the following stores.

| Store        | Key                      | Contents                                                                                                           |
| ------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| roster       | snapshot UUID            | One event, operator, gate, display labels, server issue and expiry times and last local write time in milliseconds |
| eligible     | SHA-256 hex              | Fingerprint of roster ID, colon and lowercase ticket UUID                                                          |
| used         | event ID and ticket UUID | Local observation UUID, shared across gates and tabs                                                               |
| observations | scan UUID                | Event, gate, operator, roster ID, raw ticket ID and local capture timestamp                                        |
| outbox       | scan UUID                | Operator index for pending counts                                                                                  |

Preparing replaces only roster and eligible records. Local storage holds the active snapshot ID. Locking disables its use. Pending records and ticket IDs remain on disk, including after sign-out. Restrict device access. Local history and used markers currently have no automatic cleanup.

## Phase 3 additions

Events embed up to 31 additional gates with ObjectId, display name and lowercase key. Main entrance has the virtual ID `main` on every event. Memberships and scan observations use gateId strings, defaulting to `main`. A membership references a session document ID, never the cookie value. Removing the membership preserves prior observations. Revocation changes an active ticket to revoked without releasing capacity.

## Phase 2 additions

Events also store category and venue strings, description text and a boolean sample marker. API creation accepts Technology, Music, Design, Workshops, Sports or Community. The venue is limited to 160 characters and the description to 2,000. The server controls the sample marker. The (opensAt, _id) index supports stable chronological ordering. An attendee index on registrations supports the private ticket list. Event retention applies to new metadata.

## Why these boundaries

Embed bounded data that is always claimed together, including remaining capacity in an event and canonical scan ID in a ticket. Reference independently growing sets such as memberships, registrations and observations. Embedding every scan would make an event document grow with the queue and serialize unrelated ticket writes. Tickets reference their attendee through registration. A presented ID can be invalid, so scans store the attempted UUID even without a ticket match.

A server decision is accepted, duplicate, invalid, wrong_event, expired, too_early, revoked or cancelled. Only accepted and duplicate point to a canonical observation. An accepted scan points to itself. Expiry is derived on read. Unique constraints are created before startup. For large deployments, move index changes to controlled migrations and validate query plans against actual workload.

## Fictional document excerpts

Symbolic IDs stand in for ObjectIds and UUIDs. Credentials, timestamps unrelated to the example and transport metadata are omitted. These excerpts describe one checked-in attendee.

```json
{
  "users": [
    { "_id": "U1", "email": "organiser@gategrid.example", "role": "organiser" },
    { "_id": "U2", "email": "isha@gategrid.example", "role": "attendee" }
  ],
  "sessions": [{ "_id": "S1", "user": "U1", "expiresAt": "2027-01-01T17:00:00.000Z" }],
  "events": [
    {
      "_id": "E1",
      "owner": "U1",
      "name": "Gwalior Campus Tech Day",
      "capacity": 3,
      "remaining": 2,
      "policy": "online_only"
    }
  ],
  "memberships": [{ "event": "E1", "user": "U2", "role": "volunteer" }],
  "registrations": [{ "_id": "R1", "event": "E1", "attendee": "U2", "key": "K1" }],
  "tickets": [
    {
      "registration": "R1",
      "event": "E1",
      "ticketId": "T1",
      "status": "checked_in",
      "acceptedScanId": "A1"
    }
  ],
  "scans": [
    {
      "event": "E1",
      "ticketId": "T1",
      "operator": "U1",
      "client": "S1",
      "scanId": "A1",
      "decision": "accepted",
      "canonical": "A1"
    },
    {
      "event": "E1",
      "ticketId": "T1",
      "operator": "U1",
      "client": "S1",
      "scanId": "B1",
      "decision": "duplicate",
      "canonical": "A1"
    }
  ]
}
```

## Deferred collections

General audit logs and delivery records need separate actors, privacy rules and retention. The current immutable-by-API scan record is the online audit trail.

### Lifecycle fields

- Events now have state (draft, published, cancelled), visibility (public or private), invitations (up to 50 normalised emails), revision (integer starting at zero) and an optional original creation digest for replay after edits. Only owners see addresses. Invitations follow event retention. Legacy records default to published and public.
- User verified is a boolean defaulting to false. Optional verify and reset subdocuments contain a SHA-256 digest string and an expiry date. The newest link of each purpose replaces the old one. Consumption clears the field. Expired values no longer match but remain until replaced or cleared. These lookups are currently unindexed and should be measured at scale.
- Both user and session carry an integer version defaulting to zero. A password reset increments the user version and deletes the user's sessions in the same transaction. An older version fails authentication even if an overlapping login finishes late.

## Volunteer access

- Membership revision starts at zero, including pre-existing assignments. Reassignment increments it and unsets client and boundUntil. Binding a scanner leaves the revision unchanged.
- Event accessSequence orders access changes independently of the event editor revision.
- AccessChange records event, sequence, actor, volunteer, action, optional from and to gate IDs, and server time at. The unique event and descending sequence index supports the owner’s latest 20 entries. No emails, session credentials, or tickets are copied into history.

## Exclusive entry

Event policy accepts exclusive. Gate order freezes at activation. Event checkouts store gateId, rosterId, operator and an optional activateBy timestamp. Its absence means the checkout was activated and requires explicit release. Expired unactivated reservations are ignored and cleaned on subsequent checkout. Exclusive scans increment partitionVersion to conflict with checkout and release.

A partial index over event, rosterId, operator and decision supports release counts for scans with receipts. Dexie roster records optionally include exclusive, count and sealed. These fields require no index migration. The existing observation transaction increments count. Sealing prevents further offline use even if a release response is lost.

## Platform administration

Users have a boolean admin flag, default false. Existing accounts missing the field are treated as ordinary accounts. Effective admin access also requires verified. Changes increase version and remove sessions, verification links and password reset links atomically.

AdminChange stores the target account ObjectId, action grant or revoke, source cli and server timestamp at. The descending compound index on at and _id supports the most recent 20 changes. The API exposes only the final six characters of the account ID. Suffixes can collide. They are display hints and must never be used for permission decisions.

## Account status

User.suspended is a boolean with a default of false. Older documents without the field remain active. User.version serves as the optimistic concurrency check and session generation. A status change increments it and removes the user's sessions and pending verification and recovery links.

AdminChange now also records suspend and reactivate with source admin, actor ObjectId, target account ObjectId and reason security, conduct or review. The overview returns shortened IDs. Original CLI entries keep their existing format.

## Event reports

EventReport stores event and reporter ObjectIds, the reported revision and name, category, details up to 500 characters and submitted time. Decision starts as pending. On dismissal or cancellation the same record stores reviewer ObjectId, reviewed time, reviewedRevision and a rationale up to 300 characters. No API edits a completed decision.

The unique index on event, reporter and revision enforces one submission per listing version. Pending order uses decision, submitted and _id. History uses reviewed and _id descending. Both views return ten rows per page. New decisions can shift page boundaries.

## Operator checkout lookup

The sparse index on checkouts.operator supports lookup of exclusive gate holders for account moderation. The query still checks activation deadlines. Registration pacing is process-local and adds no durable lock fields. The unique event and attendee constraint and transactional capacity write remain authoritative.

## Guided tour preference

The browser stores gategrid.tour.v1 with the value seen when someone starts the walkthrough or dismisses the invitation. This flag is shared by accounts in that browser profile. If storage is blocked the current page keeps the preference in memory. It contains no user ID or scan data and does not affect permissions.
