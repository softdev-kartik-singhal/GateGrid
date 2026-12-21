# 0012 · Event reports and independent decisions

## Reporting

A signed-in user can report a published event they can view, except their own event. Private events require a verified invitation. A unique index permits one report per reporter and event revision. An edit allows a fresh report. Duplicate submissions receive HTTP 409. The server retains the reported name and revision, category and description of the issue. It does not retain a complete historical listing.

The submission route avoids organiser notifications. Reports stay in the administrator queue. Reviewers can see the current listing for a reported event, including a private listing. The queue omits reporter and owner identifiers, invitations and ticket information. The reporter’s own words can still identify someone. Avoid personal information in reports and decisions. Retention, redaction and abuse handling need review before deployment.

## Decisions

The oldest pending submissions appear first. Only a verified administrator who neither owns the event nor filed the report may decide it. If all available administrators have a conflict, the report stays pending until an independent reviewer is available. The reviewer must give a reason and consider any change since submission. They may dismiss the report or permanently cancel a published event. Other reports remain separately reviewable. If the event is already cancelled, dismiss remaining reports with an explanation.

The API reads the pending report and event revision in a transaction. A cancellation uses the organiser cancellation routine, preserving checked-in tickets and cancelling unused active tickets. It removes waitlist rows, records the reviewer, time, decision, rationale and reviewed revision, then commits. A concurrent reviewer conflicts on the report document. A concurrent listing edit conflicts on the event document during cancellation. A stale request receives HTTP 409. Reload the queue or review history after a lost response.

Cancellation does not revoke a downloaded offline roster. Stop physical admission and reconnect staff devices. Keep observations for reconciliation. A dismissal has no effect on tickets or the event.
