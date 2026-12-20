# Phase 0 · The service boundary

**Walkthrough.** Start a private local replica and the Express server. Node loads validated configuration, connects, checks for a writable replica primary and builds indexes before listening. Each API request receives a random correlation ID. Try GET /api/v1/health/live and /api/v1/health/ready. Stop the local database after startup. Liveness still answers. Readiness should report 503. Restore the database and verify recovery. The automated negative test injects a failed readiness check.

**Beginner — why TypeScript and Zod?** TypeScript catches mistakes in code before execution. A JSON request or an environment variable arrives at runtime. Zod checks these boundaries and rejects unexpected values. The compiled API runs on Node.

**Intermediate — why two probes?** Liveness is an O(1) in-process response. Readiness adds a bounded MongoDB round trip to check writable primary status. A load balancer can stop routing traffic during database trouble. Restarting a healthy process on dependency failure can amplify the outage. Neither probe performs a write.

**Advanced — what does a single-node replica set prove?** It runs real transaction and index semantics. There is no second node to elect if it fails. Production needs redundancy, authentication, backups, TLS and a tested recovery plan. On termination the server stops accepting requests, drains active work, disconnects MongoDB and enforces a time limit.

**Interview summary.** I separated the application factory from the process entry point so tests can drive the same HTTP middleware against an isolated MongoDB instance. Mocked responses alone would miss startup races and transactional conflicts.
