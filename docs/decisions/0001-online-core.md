# 001 · Online authority and project boundaries

**Decision.** Start with an npm workspace and a feature-oriented Express modular monolith. One process simplifies local tracing, deployments and transactions. Microservices would add network failures and coordination before we have an independent scaling need. Add a web workspace when the UI consumes real endpoints. Defer cache, jobs and sockets until measurements or features justify them.

- TypeScript checks internal contracts at build time. Zod checks untrusted bytes at runtime. ESLint and Prettier standardise review. Vitest and Supertest drive the same app that Node serves.
- MongoDB with Mongoose matches the requested stack. A single-node replica set provides transaction semantics locally, without redundancy. A conditional write protects a single scarce resource. A transaction also couples each claim to its dependent records. A relational database with constraints and transactions would also fit. Avoid process mutexes across instances.
- Use opaque revocable browser sessions in MongoDB. Signed self-contained tokens complicate immediate revocation. Use built-in asynchronous scrypt with per-password salt, random session tokens and stored token digests. Same-origin clients, HttpOnly cookies and explicit request headers keep browser credentials out of JS storage. Rate-limit costly auth paths. Helmet sets defensive headers. Pino writes structured, allowlisted metadata.
- One registration key per event and one scan ID per physical observation. A repeated ID must match its original inputs. Separate ticket state from observations. Count claimed tickets from MongoDB to avoid a second hot counter.
- A client retry after a lost acknowledgement can arrive after the event sells out or the ticket is used. Return the saved result before evaluating changing business conditions, after checking authority. The first successful commit wins.
- Use a local native or containerised replica set. Run integration tests in disposable databases with a real server. Mocks cannot demonstrate write conflicts.

## References

[MongoDB conditional writes](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/), [Mongoose transactions](https://mongoosejs.com/docs/transactions.html), [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [CSRF defences](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
