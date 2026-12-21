# 0011 · Account suspension and reactivation

A verified platform administrator can look up a single account using its exact normalised email. POST keeps that email out of the URL and browser history. The response contains a limited profile and a warning if the account holds an exclusive gate. This warning is a point-in-time observation. A checkout can change after lookup.

The administrator selects a reason category and confirms the action. The server rejects status changes to the caller or any administrator. To suspend an administrator, a trusted operator must first revoke administrator access. A suspended account cannot receive a new grant.

Each change checks the account version and current status in a transaction. The write increments the version, clears verification and reset links, deletes sessions and appends a dated audit record with actor, target and reason. Two concurrent suspensions result in one change and one stale response. After a lost response, look up the account again. Reactivation requires a fresh login. It never restores an earlier session.

Sign-in returns the same credentials error as other invalid sign-ins. Password recovery retains its generic response and skips delivery. New authenticated requests fail while suspended. Already accepted requests can finish. Live subscriptions recheck access periodically and scanner heartbeats reauthenticate.

Suspension leaves event ownership, assignments, tickets, waitlist entries and observations intact. A ticket may still be presented by its holder. Revocation is an independent organiser decision. A disconnected scanner cannot learn of a suspension until reconnect or expiry. Hold the physical lane and preserve browser data. An exclusive gate can remain locked while the operator cannot sync. Reactivate only after review and reconcile on the original device.

Email lookup uses the existing unique email index. Gate warnings also query event checkouts. Measure this query at scale. Administrator access and the database operator role are sensitive. Keep real user information out of screenshots, request logs and audit descriptions.
