# 0007 · Promotion notifications

The ticket transaction inserts one notice per registration. This notice doubles as the attendee inbox item and durable work record. A rollback removes both. A Redis outage cannot block promotion. Marking an alert read and writing a preview are independent operations.

Every 15 seconds the development dispatcher reads at most 50 due notices. With hosted Redis configured, BullMQ queues only the MongoDB notice ID as payload and job identity. The API declares ioredis explicitly because BullMQ loads its default Redis driver as an optional peer. Without Redis the dispatcher calls the same delivery function directly. GitHub Actions uses disposable Redis for the queue integration test.

The worker claims work with a conditional MongoDB update and a one-minute lease. It skips expired events, cancellations and inactive tickets. Failed previews back off exponentially and the fifth failed attempt sets a terminal failed state. A crash leaves the claim eligible for recovery after its deadline. The filename is stable so a replay replaces the same preview. A real provider would need its own idempotency and delivery policy. No outbound mail provider is enabled.
