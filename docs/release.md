# Release and recovery runbook

## Select an environment

For a portfolio demonstration use the existing Mac and Atlas development database. For a private hosted pilot, one small persistent Linux host can run both the TLS reverse proxy and container. A managed container service reduces host maintenance but must support persistent WebSockets, HTTPS, stable Atlas egress and a continuously running instance. Compare current quotes before purchasing. Avoid multi-instance routing until Socket.IO fanout, distributed rate limiting and load tests cover that topology.

## Prepare and verify

1. Use a dedicated Atlas deployment with a restricted network allowlist. Rotate any connection credential previously shared in chat. Keep runtime secrets in the deployment secret store. The application needs collection and index creation permissions on gategrid. Keep backups separate.
2. Build from a verified commit or unpack the successful CI archive with `docker load -i gategrid.tar.gz` and tag the loaded gategrid:ci image with the commit. The example below builds from the current checkout. Export APP_ORIGIN as the exact HTTPS origin without a trailing slash and inject MONGODB_URI through the host secret manager. Use an isolated deployment directory without a development .env.
3. Configure a single trusted HTTPS reverse proxy to 127.0.0.1:4100, preserve Host and Origin, forward WebSocket upgrades and disable API caching. The application currently uses the immediate peer address for rate limits. A shared proxy can therefore hit the 300 requests per minute limit across all clients. Resolve trusted client-IP handling and retest before public traffic.
4. Confirm the image, readiness and database target before accepting any users.

```sh
export RELEASE_TAG="$(git rev-parse --short HEAD)"
docker compose -f compose.production.yml up -d --build --wait
curl -fsS http://127.0.0.1:4100/api/v1/health/live
curl -fsS http://127.0.0.1:4100/api/v1/health/ready
```

Check the public origin, secure session cookie, browser console, scanner reload, camera permission and dashboard reconnect. Use synthetic accounts. Production outbound email, verification delivery and password recovery need an approved provider. Never mount the development mailbox on a public server.

## Outage and rollback

Stop physical admission if readiness fails, an exclusive checkout cannot sync, clocks disagree or operators cannot verify a pass. Direct attendees to staffed review. Preserve scanner storage and capture counts without copying QR codes. Keep one supervisor responsible for reopening the lane. Once ready, sync the original devices, compare accepted counts, resolve conflicts and release exclusive gates.

Record the current and previous image tags before each release. To roll back, set RELEASE_TAG to the last known good local tag and run `docker compose -f compose.production.yml up --no-build -d --wait`. Validate data compatibility before switching. Never roll back the database merely to undo an application build.

For data loss, freeze writes and restore a backup to an isolated destination. Validate registration and ticket counts, remaining capacity, unique indexes and confirmed admissions. Invalidate old sessions and recovery links before cutover. Reconcile pending scanner data against the recovered ledger before reopening. The CI rehearsal covers a disposable single-node replica only. Atlas restore permissions, backup availability and recovery times need a separate rehearsal.
