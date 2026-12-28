# GateGrid portfolio kit

## Two-minute walkthrough

1. Open a fictional Gwalior event, reserve a seat and show the assigned pass. Keep its code off public recordings.
2. Open the organiser dashboard. Scan one ticket twice. Explain how both observations survive while one admission counts.
3. With two separate profiles on a provisional event, prepare rosters, disconnect both, present the same unused pass and reconnect in reverse order. Show the pending count, conflict and canonical admission. Repeat the explanation with exclusive gates and the availability cost of a lost device.
4. Show the [benchmark results](verification/performance.md) and the [release procedure](release.md). Explain why a short test on one replica cannot establish campus-scale capacity.

For a physical rehearsal, use two phones with separate accounts and a trusted HTTPS origin. Check camera focus, backgrounding, clock skew, storage failure, reload without connectivity, repeat scan refusal, sync order and recovery after losing a response. Record device models, OS, browser versions and actual outcomes before claiming device coverage.

## Resume bullets

- Built GateGrid with React, TypeScript, Express, MongoDB and Socket.IO, supporting offline QR check-in, IndexedDB reconciliation, waitlists and audited event moderation.
- Reduced registration p95 from 387 ms to 63 ms in a synthetic ten-client k6 comparison by pacing competing event writes. Verified zero duplicate canonical admissions across six controlled workload stages.
- Automated API and browser tests, database recovery checks and non-root Docker packaging with GitHub Actions.

## Interview practice

**Why did the median rise while p95 fell?** Waiting for a turn adds delay to requests that might otherwise win immediately. It reduces repeated transaction conflicts for slow requests.

**Can the queue prevent overselling across servers?** No. Conditional writes and transaction constraints protect capacity across writers. The process queue reduces contention only.

**Why separate liveness and readiness?** A process can respond while MongoDB cannot accept writes. The router should withhold traffic during that interval and allow the process to reconnect.

**What would you verify next?** Collect repeated distributions on identical hardware, measure replica failover under traffic, validate operator recovery on real phones and rehearse the Atlas backup procedure.
