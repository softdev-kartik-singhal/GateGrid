# 0008 · Volunteer access history and reassignment

## Decision

An organiser must choose **Reassign** to release a scanner binding. The email assignment command only creates a membership. Repeating it returns ALREADY_ASSIGNED. The original user-ID grant endpoint remains idempotent and retains its existing account lookup rules.

A new membership starts at revision zero. The owner sends the membership ID and the revision shown in the team view when moving or removing a volunteer. A successful reassignment increments the revision even when the gate stays the same. A stale request receives STALE_ASSIGNMENT. Creating a fresh membership after removal gives it a new ID, preventing old requests from applying to it.

Each access command authorises the owner in a MongoDB transaction and updates the event sequence. This serializes competing first grants. It also adds contention with registrations on that event, so keep this operation off the scan path. The membership write conflicts with concurrent session binding. The same transaction records the actor, volunteer, gate change and server timestamp. The sequence orders changes and may have gaps on repeated legacy grants.

## Limits

The owner sees the newest 20 entries. History starts at rollout. Only the application treats it as append-only. Database administrators can modify records. Retention policy and platform-wide audit review remain open.

Resetting a binding lets the next eligible session claim access. An old session that is still signed in could claim it again. Stop scanning, synchronise and sign out before moving. A disconnected phone can keep using an unexpired provisional roster. If the old phone cannot sync, pause physical entry and escalate to the organiser. Preserve browser data for reconciliation. Exclusive offline partitions require a separate ticket allocation and handoff protocol.
