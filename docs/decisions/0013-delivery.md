# 0013 · Contention and release boundaries

One API process admits one registration transaction at a time per event. Up to 64 requests including the current writer share a FIFO. Further requests receive 429. A queued request checks its wait when its turn arrives and rejects waits over five seconds. This is not a hard network timeout. A finally block always passes the turn on. Different events proceed independently.

The queue cannot coordinate multiple servers. Capacity checks, unique indexes and MongoDB transactions remain authoritative. The direct writer race test bypasses pacing. Keep the same idempotency key on retries. Reassess queued request expiry and backpressure before increasing concurrency.

A single non-root container serves the React build, API and sockets. The host publishes loopback only. Terminate TLS at a trusted reverse proxy and preserve WebSocket upgrades. Production has no preview mail worker. CI builds with a restricted context, tests static assets in isolation and exports a short-lived Docker archive. Only use an archive from a successful complete workflow. Promotion to a public host requires separate authorisation.
