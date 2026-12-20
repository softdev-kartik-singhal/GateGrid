# 0003 · Provisional check-in

Accepted for controlled Phase 4 rehearsals.

**Authority.** Online only remains the default. A roster request checks the operator and gate and uses the existing volunteer session lease in a MongoDB transaction. The server takes the earliest of event close, session expiry, volunteer lease expiry and 15 minutes. The short window limits stale access during a rehearsal. It also requires frequent preparation during extended outages.

**Data minimisation.** The server sends one salted fingerprint per eligible ticket. The random snapshot ID prevents identical fingerprints across downloads. The browser can compare a presented code without receiving a list of reusable codes. A 5,000-ticket cap bounds hashing, transfer and browser writes. Larger rosters need measurement and a paged snapshot protocol. Locally presented codes are sensitive and persist in the queue.

**Durability.** The Vite build generates an allowlist of static resources. The worker serves the scanner on navigation failure and leaves API requests alone. Dexie gives us typed IndexedDB tables, reactive counts and a transaction spanning multiple stores. Compute the digest before entering the transaction. Recheck the active roster inside it. Signal provisional acceptance only after commit. Refreshing the roster leaves the event-wide used markers intact.

**Trust boundary.** A prepared browser profile can resume without a network session check. Anyone with access to that unlocked profile can use it. Sign-out locks the snapshot. Disconnected devices cannot learn of later changes until they reconnect. The browser clock and local data can be manipulated. Eviction can destroy pending work. Stop entry if local evidence is missing. The provisional count is local and cannot establish confirmed attendance.
