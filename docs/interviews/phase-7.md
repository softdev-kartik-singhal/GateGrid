# Phase 7 · Waitlist interview exercise

**Why increment a counter on the event?** Two browsers can have different clocks. The event counter orders committed joins and makes them compete with capacity edits on one document.

**What if the organiser submits twice?** The first save changes the revision. The second stale edit fails. Unique registration and ticket indexes provide another safeguard.

**How can you test fairness?** Fill an event, join as A then B and add one seat. A should receive a ticket while B moves to position one. Try concurrent saves in the [API test](../../apps/api/tests/waitlist.test.ts).
