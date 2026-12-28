# GateGrid architecture

## 1. System boundary

Solid links are implemented. Dashed links are planned.

```mermaid
flowchart LR
  Client[React browser portal and HTTP clients] --> API[Express v1]
  API --> Auth[Sessions and permissions]
  API --> Reg[Event registration]
  API --> Admit[Online admission]
  Auth --> DB[(MongoDB replica set)]
  Reg --> DB
  Admit --> DB
  Scanner[Online camera or manual input] --> API
  PWA[Offline scanner] -->|Prepare roster online| API
  PWA -->|Reconnect and sync| Admit
  Admit --> Review[Owner conflict report]
  PWA --> Local[(IndexedDB)]
  PWA --> Shell[Service worker and static cache]
  API -->|Successful write| Socket[Socket.IO]
  Scanner -->|Heartbeat| Socket
  Socket -->|Station state| DB
  Socket -->|Changed| Staff[Live owner dashboard]
  Staff -->|Snapshot and CSV| API
```

The API is a modular monolith. Routes parse inputs and translate service results. Services enforce policy. Unique indexes and conditional writes protect state across processes. The test harness sends parallel HTTP calls to one real server. Each transaction executes its own queries sequentially.

## 2. Relationships

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ EVENT : owns
  USER ||--o{ MEMBERSHIP : receives
  EVENT ||--o{ MEMBERSHIP : grants
  USER ||--o{ REGISTRATION : books
  EVENT ||--o{ REGISTRATION : holds
  REGISTRATION ||--|| TICKET : issues
  EVENT ||--o{ TICKET : scopes
  EVENT ||--o{ SCAN : records
  USER ||--o{ SCAN : operates
  TICKET o|--o{ SCAN : presented
```

A rejected unknown ID can have no matching ticket. A scan retains the non-secret session document ID for attribution after the session expires. See the [dictionary](../database/dictionary.md).

## 3. Authentication

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant M as MongoDB
  C->>A: POST auth/login, JSON and X-GateGrid
  A->>M: Look up normalized email
  A->>A: Verify scrypt password
  A->>M: Save token digest and expiry
  A-->>C: HttpOnly session cookie
  C->>A: Protected request with cookie
  A->>M: Match digest, check expiry, load role and event access
  A-->>C: Service result or 401/403
  C->>A: POST auth/logout
  A->>M: Delete session
  A-->>C: Clear cookie
```

## 4. Registration and last seat

```mermaid
sequenceDiagram
  participant A as Attendee A
  participant DB as MongoDB
  participant B as Attendee B
  A->>DB: Transaction A, new event/key, remaining > 0
  B->>DB: Transaction B, different key, same seat
  DB->>DB: A decrements and inserts registration and ticket
  DB-->>A: Commit, 201 with both IDs
  DB-->>B: Conflict, retry in a fresh snapshot
  B->>DB: Conditional decrement matches zero rows
  DB-->>B: 409 SOLD_OUT
  A->>DB: Retry original key after lost response
  DB-->>A: Saved result, 200
```

The winner can be either attendee. Each transaction aborts on downstream failure. Registration opens immediately and closes at the check-in deadline. Reusing a key across users returns 409.

## Waitlist and promotion

```mermaid
flowchart LR
  Join[Join full event] --> Access[Check access and booking]
  Access --> Queue[Increment sequence and insert entry]
  Edit[Increase capacity] --> Select[Select earliest waiting entries]
  Select --> Issue[Insert registrations and tickets]
  Issue --> Notice[Insert recipient notice]
  Notice --> Remove[Delete promoted entries]
  Remove --> Commit[Commit capacity and tickets together]
  Commit --> Inbox[My tickets]
  Commit --> Poll[Development dispatcher]
  Poll -->|Optional| QueueJob[BullMQ notice ID]
  QueueJob --> Claim[Claim due preview in MongoDB]
  Poll -->|Without Redis| Claim
  Claim --> File[Private preview file]
```

## 5. Ticket lifecycle

```mermaid
stateDiagram-v2
  [*] --> Active: issue
  Active --> CheckedIn: successful online commit
  Active --> Expired: server time reaches validUntil
  Active --> Revoked: future management action
  Active --> Cancelled: future management action
  CheckedIn --> CheckedIn: repeat scan logged
```

Expiry is computed from server time, with an inclusive start and exclusive end. Owners can cancel events and revoke active tickets. Saved PDF copies remain subject to server checks.

## 6. Online admission and retry

```mermaid
sequenceDiagram
  participant A as Client A
  participant S as Server transaction
  participant B as Client B
  A->>S: Ticket T, observation A1
  B->>S: Ticket T, observation B1
  S->>S: Check event, gate and session lease before replay lookup
  S->>S: Claim unused T, insert A1, commit together
  S-->>A: accepted, canonical A1
  S->>S: B1 sees T in use, persist duplicate linked to A1
  S-->>B: duplicate, canonical A1
  A->>S: Retry identical A1
  S-->>A: Read original decision without another write
```

The session ID identifies an online client. It supplies no proof of physical device identity. The first volunteer scan acquires a four-hour session lease inside the transaction. Owners can scan from multiple sessions. See [online scanning](../decisions/0002-scanning.md).

## 7. Offline check-in · provisional

```mermaid
flowchart TD
  Capture --> Policy{Allows offline?}
  Policy -->|No| Stop[Staff review or wait]
  Policy -->|Yes| Eligible{Assignment, roster, ticket, local use valid?}
  Eligible -->|No| Stop
  Eligible -->|Yes| Tx[One IndexedDB transaction]
  Tx --> Write[Observation, used marker, outbox]
  Write -->|Commit| Pending[Provisional only]
  Write -->|Abort or quota| Stop
```

## 8. Synchronisation

```mermaid
flowchart LR
  Trigger[Launch, foreground, recovery or retry] --> Queue[Read pending items]
  Queue --> Batch[Up to 20 per event and operator]
  Batch --> Verify[Recheck each observation independently]
  Verify --> Ack{Durable decision returned?}
  Ack -->|Yes| Save[Mark acknowledged locally]
  Ack -->|Access error| Hold[Keep item pending for operator]
  Ack -->|Unknown| Backoff[Back off and retain ID]
  Backoff --> Queue
```

## 9. Cross-device conflict

```mermaid
sequenceDiagram
  participant A as Offline A
  participant B as Offline B
  participant S as Canonical store
  A->>A: T9 provisional, A41
  B->>B: T9 provisional, B08
  B->>S: B08 commits first
  S-->>B: Accepted
  A->>S: A41 arrives later
  S-->>A: Conflict linked to B08
  B->>S: Replay B08
  S-->>B: Original acceptance
```

Commit order establishes the database winner. It cannot establish who walked in first. A duplicate online is an immediate refusal. A conflict after provisional entry requires review and cannot reverse physical entry.

## Live attendance

```mermaid
sequenceDiagram
  participant S as Scanner
  participant API as GateGrid
  participant D as Dashboard
  S->>API: Submit observation
  API->>API: Commit transaction
  API-->>D: Event changed
  D->>API: GET analytics
  API-->>D: MongoDB snapshot
  S->>API: Event queue heartbeat
  Note over D: Disconnect masks queue estimates
  D->>API: Reconnect and request a new snapshot
  API-->>D: Totals and last-seen times
```

## 10. Deployment boundary

```mermaid
flowchart TB
  subgraph Local
    Host[Express API and Vite build on loopback 4100]
  end
  Host -->|Authenticated TLS| Atlas[(MongoDB Atlas gategrid)]
  subgraph Future
    Browser[Phone or laptop] --> TLS[HTTPS same-origin reverse proxy]
    TLS --> Web[React static assets]
    TLS --> App[Versioned API and sockets]
    App --> Mongo[(Private replicated MongoDB)]
    App -.-> Jobs[Optional Redis and BullMQ]
  end
```

Atlas hosts the database. The API and web application remain on loopback. Production requires secrets management, database authentication, a proxy and trusted origin policy, cross-instance rate limiting, monitoring, backups, recovery testing and explicit publication permission.

## Event lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft
  [*] --> Published
  Draft --> Published: owner publishes
  Draft --> Cancelled: retain privately
  Published --> Published: revision checked edit
  Published --> Cancelled: cancel unused tickets
  Cancelled --> [*]
```

Private event access requires owner identity or a verified invitation. Drafts are visible only through the owner catalogue. Cancellation retains every booking and observation.

## Volunteer reassignment

```mermaid
sequenceDiagram
  participant Owner
  participant API
  participant MongoDB
  Owner->>API: Membership, revision and destination gate
  API->>MongoDB: Check owner and gate, advance access sequence in transaction
  alt Current membership and revision
    API->>MongoDB: Change gate, clear binding, increment revision and append history
    MongoDB-->>API: Majority commit
    API-->>Owner: Refresh team and history
  else Stale request
    API->>MongoDB: Abort transaction
    API-->>Owner: 409 STALE_ASSIGNMENT and reload team
  end
```

## Exclusive gate checkout

```mermaid
sequenceDiagram
  participant A as First scanner
  participant DB as GateGrid and MongoDB
  participant B as Replacement scanner
  A->>DB: Reserve gate
  DB-->>A: Roster ID without fingerprints
  A->>A: Persist release handle in IndexedDB
  A->>DB: Activate before deadline
  DB-->>A: Gate-specific fingerprints
  B->>DB: Check out same gate
  DB-->>B: 409 Gate held
  A->>A: Record offline scans and count atomically
  A->>DB: Sync original scan IDs
  DB-->>A: Durable decisions
  A->>A: Seal after outbox drains
  A->>DB: Release roster ID and count
  alt Counts agree and all accepted
    DB-->>A: 204 Released
    B->>DB: Reserve and activate fresh roster
  else Count mismatch or conflict
    DB-->>A: 409 Hold entry
  end
```

## Platform administration

```mermaid
sequenceDiagram
  participant CLI as Database operator
  participant DB as MongoDB Atlas
  participant Browser
  participant API
  CLI->>DB: Transaction to grant or revoke a verified account's access
  DB->>DB: Update permissions and version, clear sessions and links, record change
  DB-->>CLI: Majority commit
  Browser->>API: New login and GET /admin/overview
  API->>DB: Check session, version, verified status and admin flag
  alt Verified administrator
    API->>DB: Read counts and latest 20 changes in a snapshot
    API-->>Browser: Platform totals and shortened account IDs
  else Missing session or access
    API-->>Browser: 401 or 403
  end
```

## Account status change

```mermaid
sequenceDiagram
  participant Admin
  participant API
  participant DB as MongoDB Atlas
  Admin->>API: Exact email in lookup request body
  API->>DB: Verify admin, find account and check gate ownership
  API-->>Admin: Account, version and checkout warning
  Admin->>API: Confirm action with account ID, version and reason
  API->>DB: Recheck authority, target protection and version
  alt Current and eligible
    DB->>DB: Change status, increment version, clear sessions and links, append audit
    DB-->>API: Majority commit
    API-->>Admin: Updated status and version
  else Protected or stale
    API-->>Admin: Reject with 403 or 409
  end
```

## Reported events

```mermaid
sequenceDiagram
  participant Attendee
  participant API
  participant DB as MongoDB Atlas
  participant Reviewer
  Attendee->>API: Report listing revision with category and details
  API->>DB: Check visibility and insert unique report
  API-->>Attendee: 204 Received
  Reviewer->>API: Request pending reports
  API-->>Reviewer: Reported name, concern and current listing
  Reviewer->>API: Decision, rationale and current revision
  API->>DB: Verify independent reviewer and pending state
  alt Cancel published event
    DB->>DB: Cancel event and unused tickets, clear waitlist, save decision
  else Dismiss report
    DB->>DB: Save decision only
  end
  DB-->>API: Commit transaction or reject competing decision
  API-->>Reviewer: 204 on success or 409 on stale review
```

## Delivery and verification

```mermaid
flowchart LR
  Phones[Scanner and web clients] -->|HTTPS and WSS| Proxy[Host TLS proxy]
  Proxy -->|Loopback port 4100| App[Non-root Express container]
  App -->|TLS| Atlas[(MongoDB Atlas)]
  CI[GitHub Actions] --> Tests[API and Chrome suites]
  Tests --> Replica[(Disposable replica)]
  Load[k6 on dedicated runner] --> Bench[Test API]
  Bench --> Isolated[(Synthetic replica)]
  CI --> Image[Smoke-tested Docker archive]
```

The production image serves the Vite build and API together. The development server can serve its shell while retrying initial Atlas connectivity. It gates data routes, readiness and socket handshakes until database setup completes. The production entry point waits for database setup before listening.
