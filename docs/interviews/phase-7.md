# Phase 7 · Waitlist interview exercise

**Why increment a counter on the event?** Two browsers can have different clocks. The event counter orders committed joins and makes them compete with capacity edits on one document.

**What if the organiser submits twice?** The first save changes the revision. The second stale edit fails. Unique registration and ticket indexes provide another safeguard.

**How can you test fairness?** Fill an event, join as A then B and add one seat. A should receive a ticket while B moves to position one. Try concurrent saves in the [API test](../../apps/api/tests/waitlist.test.ts).

## Why use a transactional outbox?

If Redis accepted a job before the ticket committed, a rollback could still trigger an incorrect notification. If the app queued work only after commit, a crash between those steps could lose it. Saving the notice alongside the ticket closes that gap. A separate worker retries delivery. The unique registration index and conditional claim protect against repeated processing.

## Why check the revision if MongoDB already uses a transaction?

A transaction can run successfully on a stale human decision. Two organiser tabs read revision zero. One moves a volunteer to another gate. The second tries to remove that volunteer using the old view. Checking revision zero inside the transaction rejects the removal after the move commits, even when MongoDB retries the transaction. The owner must review the new assignment.

## Does releasing a scanner binding stop a disconnected phone?

No. A disconnected phone cannot see the change until it reconnects or its roster expires. Stop scanning, sync pending work and sign out first. For exclusive offline scanning, a new device must also know which tickets the previous one already admitted.

## Why keep the gate closed after an offline roster expires?

A scanner can admit a person one second before expiry and remain disconnected. A new scanner would still see that ticket as unused. Waiting for the original scanner to upload, seal and release prevents that overlap for cooperating devices. The cost is availability if the phone is lost.

## Why use a separate activation request?

The server cannot tell whether a download response reached IndexedDB. The first response contains a short reservation and no usable list. Only after persisting the release handle does the browser request fingerprints. An interrupted first request expires safely. An interrupted activation can be released from the original browser.

## Why separate administrator access from event ownership?

A platform reviewer may need to count unresolved conflicts without seeing individual event records. GateGrid checks the administrator flag for platform reporting and still checks ownership on event routes. A hidden menu alone cannot prevent direct requests.

## Why increment a version after deleting sessions?

An older login can finish creating a session after the deletion has committed. The login captured the previous account version. Comparing versions on every authenticated request rejects that session, closing the race. A new login reads the updated version.

## Why take a snapshot for dashboard counts?

Without it, a registration or check-in can commit between queries, so two totals on one screen can describe different moments. Snapshot reads keep the report consistent. The cost grows with data volume and should be measured before introducing cached counters.

## Can reactivation accidentally restore a suspended session?

Deleting sessions covers existing logins. Incrementing the user version covers a login that started before suspension and wrote its session afterward. Both status transitions increment the version. A fresh login is required after reactivation.

## Why preserve tickets when suspending an account?

An account controls access to the application. A ticket is an event entitlement with its own lifecycle and admission record. Keeping those decisions separate avoids silently changing capacity or erasing evidence. If a pass should become invalid, the organiser must explicitly revoke it.

## Why check both the report and event revision?

The report state prevents two administrators from deciding the same case. The event revision protects against cancelling a listing that the organiser changed while an administrator reviewed it. Without the second check, the reviewer might cancel a corrected event using stale information.

## What makes cancellation atomic?

The event, active tickets, waitlist and report decision all use the same MongoDB session and transaction. If any write fails, the entire cancellation rolls back. The organiser notification runs only after commit. Disconnected scanners can still hold old snapshots, so staff also need a physical stop-entry procedure.
