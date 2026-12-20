# 0005 · Live attendance

Accepted for one API process in Phase 6.

## Authority and delivery

The dashboard reads an owner-only MongoDB snapshot. The gate aggregation groups stored observations by gate. Accepted decisions count toward attendance. Replayed IDs never create another row. Registrations equal capacity minus remaining. The last hour uses twelve rolling five-minute windows based on server receipt time. A delayed offline upload appears at receipt time.

Socket.IO shares the HTTP server. WebSocket upgrades require the configured origin and an authenticated session. Owner sockets join one event room. Successful HTTP writes and station changes schedule an empty `changed` signal at most once per 450 ms per event. A failed or lost signal cannot undo a commit. Clients refetch on connection and on signals, with a 15-second refresh while the dashboard is visible. Only the HTTP snapshot returns event data. Session and role checks repeat every 15 seconds. The app shows in-page notifications when confirmation or open conflict counts increase.

## Scanner telemetry

A scanner connects with event and gate and must be the owner or an assigned volunteer. It reports an event-specific queue count or null. It sends a heartbeat every 15 seconds and after queue changes. A disconnect clears the matching connection. A late disconnect cannot clear a different connection. At 45 seconds without a fresh report, even an unclosed connection is stale. A disconnected dashboard also masks queue counts.

One browser login represents one scanner per event. Multiple tabs can alternate which gate is reported. Telemetry is self-reported and can lag or disappear. Never use this data for admission. The read-only presence check does not claim a volunteer lease. Scan and roster requests enforce the lease.

## Trade-offs

The aggregate reads the event's scans on every refresh. Measure query cost and concurrent dashboards before scaling. Multiple API instances would need shared signal delivery or change streams for immediate updates. Periodic reads can recover missed signals. The CSV uses a new snapshot, labels event and gate rows with fixed prefixes, escapes quotes and omits attendee and ticket identifiers. Data may change between viewing and exporting.
