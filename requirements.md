# IMDX Track 2 Requirements and Evidence

Status reflects repository inspection, not a fresh full runtime test. "Implemented in code" does not mean independently verified in this review.

| Assignment requirement | Status | Evidence / qualification |
|---|---|---|
| Seed two consumers, two owners and one auditor | Implemented in code | `backend/app.py` defines Maya, Leo, Iris, Jack and Avery. |
| Enforce permissions server-side | Partial / demo identity only | FastAPI dependencies and route checks exist. Identity comes from caller-supplied `X-User`, which is not real authentication and must not be exposed publicly. |
| Consumers cannot read another consumer's request | Implemented in route logic; test evidence needed | `GET /requests/{id}` checks `consumer_id` and returns 403 for a different consumer. Preserve or add a dedicated automated assertion. |
| Dataset search, sensitivity filtering and pagination | Implemented in code | `GET /datasets` in `backend/app.py`; frontend catalog filters locally against loaded graph data. |
| Each dataset belongs to a two-person owner team | Data present | `public/graph.json` contains `owner_team`; ingestion stores it. Verify all records if asserting every team has exactly two members. |
| Request purpose at least 20 characters; duration 1–90 days | Implemented in code | Pydantic `RequestCreate` and explicit stripped-purpose check in `backend/app.py`. |
| Valid request state transitions | Partial | Decision endpoint handles pending to approved/denied and revoke handles approved to revoked. Expiry is handled by helper. Verify all invalid transitions and audit records with tests. |
| Shorter granted duration controls expiry | Implemented in code | Decision endpoint caps granted days to requested days and derives `expires_at` using `DAY_SECONDS`. |
| Exactly one of two simultaneous owners succeeds; other receives 409 naming winner | Implemented for a single process; concurrency caveat | Process-local `threading.Lock`, state re-check and 409 detail in `backend/app.py`. A process-local lock does not coordinate multiple worker processes/instances. |
| Automatic expiry; test configuration 1 day = 5 seconds | Implemented as request-triggered expiry | `expire_requests` is called by selected API requests/health, and `DAY_SECONDS` supports scaling. There is no independent background scheduler visible in the implementation. |
| Append-only audit; database blocks UPDATE/DELETE | Implemented in SQLite | `audit_no_update` and `audit_no_delete` triggers in `backend/app.py`. Assignment allows trigger or DB permissions; implementation uses SQLite triggers, not PostgreSQL. |
| Audit actor, time, from/to state and reason | Implemented in code | `audit_events` schema and `audit()` helper. |
| Auditor reads all; consumer only own audit/request records | Partial / route-specific | Request list/detail and audit list have role branches. Review each endpoint and SSE channel before asserting complete access control. |
| Approval records requested and granted duration | Implemented in schema/write path | Audit table includes `requested_days` and `granted_days`; decision handler passes both. |
| SSE or WebSocket live updates | Partial | `GET /events` provides SSE and frontend uses EventSource. The stream accepts `x_user` as a query parameter but currently broadcasts the same events to all subscribers; no per-user filtering is performed. |
| Impact API includes all transitive downstream datasets and active approved requests | Partial | `GET /datasets/{id}/impact` traverses downstream edges and fetches active requests for downstream IDs. Clarify whether the selected dataset itself should be included in the request impact, and validate with test fixtures. |
| Consumer browse/search/request/My Requests/live status/granted duration/countdown | Partial | Consumer UI supports catalog, request form, request list, granted duration and countdown. It uses a seeded local fallback and is hard-wired to Maya for request creation/list presentation. |
| Owner inbox; select up to 50; bulk approve/deny with reason | Partial | UI limits selection to 50 and sends one decision call per selected request. Operations are fired independently without an aggregate per-item completion report. |
| Bulk approval duration capped per request | Backend caps each decision | Backend uses `min(granted, requested)`; frontend sends selected duration per item. |
| Optimistic UI rollback only for failed items and precise outcomes | Partial | Single-request handler rolls back the failed item. Bulk action dispatches independent calls, but selection/dialog closes immediately and has no final per-item result summary. |
| Lineage graph with pan/zoom/search/focus, highlighting and details/impact | Implemented in code; benchmark missing | Cytoscape in `src/App.tsx`; supplied graph is loaded from `/graph.json`; 300 nodes/573 edges. |
| Smooth at 1,000 nodes and measured/justified | Not verified | Cytoscape is used, but the decisions note says 1,000-node benchmark was not run. No measured latency/frame-rate evidence is included. |
| Auditor filterable timeline and CSV export | Partial | UI supports status filter and CSV export. Initial UI data includes local fallback records; confirm API data path and filters in a live test. |
| Loading, empty, error, conflict and expired-session states | Partial | Loading/empty/error/conflict patterns exist. Expired-session handling is not a real auth/session flow because the app uses demo identities. |
| Deep links for every view | Partial | Hash-based navigation and hashchange listener exist; verify direct load for each role/view route. |
| Keyboard accessibility, modal focus management, aria-live | Partial | Dialog roles/labels and an `aria-live` status node are present. Focus trapping/restoration and complete keyboard audit are not demonstrated. |
| Docker Compose and `make run` | Files present; local claim in repo docs | `docker-compose.yml` and `Makefile` exist. README/DEPLOYMENT claim local smoke verification; retain actual logs if available. |
| Public frontend URL | Deployed to Vercel Production (URL supplied by owner) | https://imdx-data-access-console.vercel.app. Frontend only; FastAPI and SQLite are not deployed. |
| Automated E2E test for two-owner conflict | Test files present; run status must be verified | Node HTTP test and Playwright spec exist. A test file is not proof of a successful run; attach/retain actual output. |
| Lighthouse mobile score | Report file present | `lighthouse-mobile.json` identifies local URL and Lighthouse 12.8.2. Reported performance score is 78 in `DEPLOYMENT.md`; local-only result, not a deployed URL score. |

## Evidence files

- Backend: `backend/app.py`
- Frontend: `src/App.tsx`
- Supplied graph: `public/graph.json`
- Conflict tests: `tests/two_owner_conflict.mjs`, `tests/two_owner_conflict.playwright.spec.ts`
- Lighthouse artifact: `lighthouse-mobile.json`
- Deployment notes: `DEPLOYMENT.md`


## Code-review clarifications

The following qualifications supersede any broader status label above:

| Area | More precise finding |
|---|---|
| Identity and authorization | The server checks roles/resource ownership, but `X-User` is client-supplied and can be changed. This is demo authorization, not secure authentication. |
| Owner race | `threading.Lock` protects one Python process only. It is not a database-atomic, multi-worker/multi-replica guarantee. |
| Expiry | Expiry is checked by selected API operations/health calls, not an independent scheduler. Expiry audit currently writes granted duration into both requested and granted duration columns. |
| SSE | Current backend broadcasts every event to all connected subscribers; it does not filter events by the connected user. |
| Impact query | BFS issues one SQL edge query per visited node, which does not satisfy the explicit no-N+1 requirement. Active approved requests are fetched for downstream nodes only; the root dataset itself is excluded. |
| Bulk UI | The frontend fires individual decision requests and closes the bulk dialog without displaying an aggregate result for every selected item. |
| Auditor export | The frontend exports its local in-memory event list; the API has a separate `/audit/export` endpoint that the UI export action does not call. |
| 1,000-node performance | No 1,000-node benchmark or measured render/layout timings are present. |
| Mobile Lighthouse | Committed report is a local preview report (performance 78/100), not a deployed URL score. |
| Playwright | The spec uses Playwright's API request fixture, not browser navigation or UI interaction. Generated run-output was removed from the tracked tree during cleanup; rerun the test and retain fresh output if required. |
