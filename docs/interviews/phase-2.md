# Phase 2 · From a browser click to a reservation

Open Explore, filter by Music, choose an event, create a fictional attendee account and reserve a ticket. Reload My tickets. Sign out and try that page again. As the seeded organiser, publish a small event and compare the dashboard with an attendee booking.

**Beginner — where does the interface come from?** Vite compiles React components, Tailwind styles and locally bundled assets. Express serves those files and returns the same HTML for browser routes. React Router reads the URL and displays the matching screen. API routes still return JSON.

**Intermediate — why use a query cache?** Search, category and page identify different results. TanStack Query separates those results and shares identical in-flight requests. A 250 ms debounce limits requests while typing. React Hook Form handles transient input. The database decides whether a seat is still available. A successful reservation refreshes tickets and availability. A failing request can be retried with the same key while the detail screen remains mounted.

**Advanced — what prevents an attendee reading someone else's tickets?** The API resolves the session cookie to an account before fetching registrations. It takes no attendee ID from the URL. The account ID scopes cached tickets and logout clears the cache. Same-origin deployment lets the browser manage the HttpOnly cookie. A separate frontend origin would need explicit browser credential and origin handling.

**Where will performance suffer?** The chronological index can serve ordered reads, but substring search can scan many records and deep offset pages cost more. The dashboard requests one summary per visible event. At scale compare indexed search, cursor pagination and a grouped owner summary. Ticket history currently returns all tickets for one account.

**How would you demonstrate correctness?** Run npm run check and then npm run e2e. The browser tests use real Express and MongoDB in an isolated database. The existing race suite still tests competing claims. Chrome viewport emulation cannot establish camera or offline behaviour on an actual phone.

## Account and event management

**Beginner — why hide and also protect private events?** Search results are only one route to a booking. A shared URL or direct API call must still check a verified account against the invitation list. Owners can see their own private events.

**Intermediate — what happens when two organisers edit the same version?** Two tabs may load revision 2. The first save commits revision 3. The second sees a stale revision on the next transaction attempt and returns 409. Reservations update the same event document. The edit derives remaining capacity from the current booked count after any retry.

**Advanced — how can cancellation race with scanning?** Cancellation writes the event and every active ticket in a transaction. A competing admission writes its ticket too. A conflict forces a retry. An earlier committed admission remains in attendance. A later attempt sees a cancelled ticket. Cancelling an event with many tickets may exceed transaction limits, so rehearse at scale before deployment.

**Why store only a digest of a reset token in MongoDB?** The emailed random value acts as a short-lived credential. A conditional update consumes a matching, unexpired digest once. Session versions make logins that used an old password invalid after reset. The local test mailbox contains usable links, so restrict access. See the [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
