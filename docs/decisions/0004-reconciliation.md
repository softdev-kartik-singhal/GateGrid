# 0004 · Reconcile provisional entries

Accepted for Phase 5.

## Delivery and persistence

A browser can lose a response after MongoDB commits. It sends at most 20 observations for one event at a time and keeps their original IDs. Each item runs through the admission transaction independently, including current permission checks on replay. Reusing an ID with a changed operator, gate, roster, ticket or capture time fails. The batch has no independent lifecycle, so no batch collection or queue service is needed.

The client checks the ordered response before committing acknowledgements and outbox deletions together. Per-item access or identity errors leave those items pending. A timeout, malformed acknowledgement or network failure schedules a retry with jitter between half and all of a doubling interval capped at 60 seconds. Launch, connectivity recovery, focus, visibility and manual retry provide additional opportunities while the app runs. Parallel tabs may repeat delivery.

## Evidence and review

The roster endpoint stores a copy of the issued fingerprints for seven days after snapshot expiry. This is additional storage proportional to roster size per download. It lets the server check event, operator, gate, snapshot membership and the reported capture window. It cannot prove physical presence or a device's time. Older Phase 4 snapshots lack receipts. Missing evidence becomes an unverified conflict. A policy switch to online only also requires review.

For a new verified observation MongoDB checks ticket status and entry hours at processing time. A late upload may therefore conflict after closing. The first successful claim establishes the canonical admission. A non-accepted provisional observation and its conflict commit together. Owner review records a reviewer and timestamp and preserves both the decision and ticket state. Removed operators must recover appropriate access before upload. Keep the original profile and involve the organiser if access cannot be restored.

This mode trades physical duplicate risk for availability. An exclusive partition would require a single authorised writer and controlled handoff, potentially closing a lane during failure. That policy remains deferred.
