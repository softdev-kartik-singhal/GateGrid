# 0006 · Waitlist promotion

A signed-in attendee can join an accessible, full event before registration closes. Existing bookings prevent joining. Each successful new join increments the event sequence in the same transaction as the queue insert. The event write serializes joins with capacity changes. A repeat join returns the current entry. A withdrawal uses the original entry ID so a delayed retry cannot delete a subsequent enrolment.

A capacity increase promotes the earliest entries and writes registrations, tickets, queue removals and the new remaining count together. An overlapping edit must retry against the event revision. This prevents a public booking from taking a seat promised to the queue. Existing event rules freeze dates and preserve invitations once tickets exist.

Free tickets allow immediate issuance without an acceptance window. MongoDB handles the work synchronously. Large promotions may exceed transaction time or memory limits, so measure before campus-scale use. Future asynchronous delivery should have durable job identity and replay tests.
