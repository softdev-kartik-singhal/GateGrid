# 0002 · Online scanning and volunteer sessions

Accepted for Phase 3.

- qrcode.react renders the ticket UUID. A PDF can outlive the ticket, so the server checks eligibility on every new observation. A copied pass can win the first scan. The QR carries no attendee details.
- jsQR decodes a cropped camera frame locally. pdf-lib generates a pass on demand. Both are loaded only for their respective tasks. This saves initial download work and avoids sending images to an external service.
- The event owns a bounded gate list. Gates restrict operator access. Tickets remain usable across gates, so all scanners share the same atomic admission claim.
- Each volunteer assignment permits one live session for four hours from its first scan. Writing the assignment inside the transaction makes competing claims and removals conflict. This adds contention per volunteer. Expiry, logout or owner reassignment allows another session to claim it. Reassignment clears the lease, so remove access entirely if the volunteer should lose permission.
- The browser holds an unanswered observation in memory. Reloading loses that retry key. Wait for a confirmed result or check with the organiser before proceeding. Offline operation requires durable writes and a separate reconciliation policy.
