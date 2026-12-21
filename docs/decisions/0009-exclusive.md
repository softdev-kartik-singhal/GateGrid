# 0009 · Exclusive offline gates

## Decision

An organiser chooses exclusive entry before the first booking. The policy update checks remaining capacity against total capacity in the same write that changes the policy. Registration writes the same event. Once enabled, the layout and policy are fixed. This prevents a later gate addition from silently rerouting issued tickets.

Gate zero is Main entrance. Additional gates follow creation order. The first eight hexadecimal digits of the random ticket UUID, interpreted as an unsigned integer modulo the gate count, select an entrance. The server computes the same result for ticket display, roster preparation and admission. Gates may receive uneven loads. The gate label is printed separately from the opaque QR value.

## Checkout and handoff

1. The scanner requests a roster. A transaction reserves the gate for up to one minute, stores a receipt and returns an empty fingerprint list. A lost response cannot leave an activated roster.
2. The scanner saves its release handle in IndexedDB and asks the server to activate. Activation checks the gate, operator and deadline and returns fingerprints once. On a lost activation response, release the saved roster before retrying. The scanner enables offline work only after saving the fingerprints.
3. The server rejects new online attempts at a held gate. Other gates can continue. In exclusive mode, admission, checkout and release write the same event document to serialize races. This can limit throughput. The 5,000 eligible ticket ceiling applies across the event before filtering.
4. An offline observation increments the roster count in the same IndexedDB transaction as its used marker and pending entry. A disconnected device cannot see new ticket issues or revocations. Local results remain provisional. A roster expires within 15 minutes.
5. Reconnect and wait for the outbox to drain. Release seals the roster in a local transaction. A sealed roster cannot scan. The server checks the original operator and roster ID and requires the reported count to equal both accepted and total observations. A retry cannot release a successor. Previous scan IDs replay their original decisions after permission checks.
6. A replacement scanner downloads a fresh roster excluding admitted tickets. For a volunteer changing devices, release first, then sign out and use **Reassign** if needed.

## Failure boundaries

Activated gates stay reserved after expiry. Loss of the device, cleared storage, rejected observations, removal before sync or an expired receipt can prevent handoff. Stop the lane and escalate to the organiser. Preserve the original browser data. There is no force unlock or automatic recovery from a conflicting observation. The original operator may release a drained checkout after removal but cannot admit or upload without current permission.

The protocol relies on the cooperating scanner, its local count and its clock. It cannot prove a device erased its roster, detect copied browser data or guarantee physical entry counts. Treat operators and devices as trusted. Additional security review, device controls and a staffed recovery procedure are required before real use.
