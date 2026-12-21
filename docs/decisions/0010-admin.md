# 0010 · Platform overview and administrator access

## Scope

An administrator can read platform totals and the newest 20 administrator access changes. Event ownership, volunteer membership and platform administration answer different permission questions. The admin flag can coexist with either account role. It grants no permission to edit another organiser’s event, scan tickets or review individual conflicts.

## Access lifecycle

Only a database operator with deployment access can run the management command. Its inputs are an action and a stable account ID. A grant requires a verified account. Public registration rejects extra fields. Accounts without an admin flag have no access.

A real change updates the flag, increments the account version, removes sessions and pending recovery links, and appends an audit entry in a single majority-committed transaction. A repeated command leaves existing sessions and history unchanged. Checking the session version also covers a sign-in that started before the command committed and created its session afterward.

Grants and revocations are visible on subsequent authenticated requests. Already displayed data and downloaded rosters cannot be remotely erased. Finish offline work before changing access. A database operator can revoke the last administrator and later grant access through the same command.

## Snapshot and limits

The API reads totals and history sequentially in one MongoDB snapshot. Admission counts come from checked-in tickets. Open events must be published and inside their entry window. Registrations include historical bookings. Open conflicts count observations awaiting review. The dashboard excludes emails, full IDs, credentials, names and individual ticket information.

Counts can become expensive at scale. The first version uses manual refresh and ordinary query refetch on focus. Measure query plans and latency before adding materialized totals. A future administrative action log needs authenticated operator identity and retention controls. The current log identifies the CLI as the source and stores the target account ID. It cannot identify the human running the command. Database operators can edit records directly.
