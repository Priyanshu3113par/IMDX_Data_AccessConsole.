# Technical Decisions — IMDX Data Access Console

This document describes the implementation currently present in this repository and explicitly distinguishes implemented behavior from limitations.

## Q1. Where is authorization enforced, and how is consumer request isolation handled?

The backend uses FastAPI's `Depends(current_user)` dependency to read the `X-User` header and resolve it against five seeded identities in `backend/app.py`. Route handlers then check roles and resource ownership. For example, `GET /requests/{request_id}` returns HTTP 403 when a consumer's ID does not match the request's `consumer_id`. The consumer list endpoint queries only requests belonging to the current consumer. Owner decision routes check that the owner's key appears in the dataset's `owner_team`.

**Important limitation:** `X-User` is a caller-supplied demo header, not an authenticated identity. A client can impersonate another seeded user by changing the header. This demonstrates server-side role/resource checks for the demo identities, but it is not secure authentication and must not be treated as production-ready authorization. A real deployment needs a verified session/token and identity derived from it. CORS is currently configured with wildcard origins and should also be restricted.

## Q2. How is the two-owner race detected, what does each user see, and how does the UI recover?

The decision endpoint serializes decisions inside one Python process with a `threading.Lock`. While holding the lock, it reads the request, checks that it is still pending, verifies the acting owner belongs to the dataset's team, then changes the state and appends an audit event. The first valid decision succeeds. A later decision sees a non-pending state and receives HTTP 409; the response includes the current state and the recorded decision-maker when available.

The frontend applies an optimistic update for a single request. When the API returns an error, it restores that request's previous local state and displays the server's error detail. The conflict test files create a request and submit concurrent decisions from Iris and Jack, expecting one HTTP 200 and one HTTP 409.

**Important limitation:** the lock is process-local. It does not coordinate multiple Uvicorn worker processes or multiple replicas. Production-grade concurrency must be enforced atomically in the database (for example, a transaction with a conditional state update and checked affected-row count). The bulk UI dispatches individual decisions and closes the dialog immediately; it does not yet provide a complete per-item result summary for mixed success/conflict batches.

## Q3. How does the graph stay smooth at 1,000 nodes, what was measured, and what was the bottleneck?

The frontend uses Cytoscape.js to render graph nodes and edges in a dedicated graph container instead of rendering each graph element as a React component. The supplied graph is loaded from `/graph.json`; its metadata reports 300 nodes and 573 edges across six layers. Cytoscape handles pan/zoom, node selection and neighborhood highlighting, while React renders the selected node's details and impact panel.

**Measurement and limitation:** the 1,000-node duplication benchmark was not completed, so no measured 1,000-node render time or bottleneck can be claimed. The existing Lighthouse artifact is a separate mobile page performance run against `http://127.0.0.1:4173/` and reports a performance score of 78; it is not a 1,000-node graph benchmark. The `cose` layout is expected to be the most computationally expensive part because it calculates node positions, but this is an expectation, not a measured finding.

## Q4. What happens if the browser loses its live connection for 30 seconds, and how does the UI become correct again?

The backend exposes an SSE endpoint at `GET /events`, sends a retry interval of three seconds and periodic keepalive comments. The frontend uses `EventSource`; when an event arrives, it reloads the authoritative request list and audit data from the API. On an EventSource error, it schedules a refresh after one second. Therefore the UI is intended to recover by fetching current server state rather than trying to reconstruct every missed event from the in-memory event stream.

**Important limitation:** the backend does not persist events or implement event IDs/replay cursors. Its subscriber list is in memory, and the current implementation broadcasts each event to every connected subscriber rather than filtering by user/resource. The `x_user` query parameter is only checked against the demo identity dictionary; it is not authentication. The event stream can therefore reveal request metadata to unrelated connected demo users. This must be fixed before any public deployment.

## Q5. What was cut, and why?

The project prioritizes a working local demonstration of the dataset catalog, request lifecycle, owner decision flow, audit storage/export, SSE notifications and Cytoscape lineage display. The following work was left incomplete or simplified within the take-home time box:

- Public deployment and a public demo URL/screen recording were not completed.
- Real authentication was replaced with seeded `X-User` demo identities so the workflow could be exercised locally.
- SQLite was used for the local runnable prototype rather than PostgreSQL. Append-only enforcement is implemented with SQLite triggers.
- Expiry is evaluated when selected API operations/health checks run; there is no independent background scheduler.
- The 1,000-node graph benchmark and full accessibility/focus-management audit were not completed.
- Bulk approvals are individual API calls and need more complete per-item result reporting.
- The UI contains seeded local fallback data so the screens remain viewable when the API is unavailable; those local-only changes are not proof of server persistence.

See `requirements.md` and `stand-ins-and-assumptions.md` for the detailed status/evidence tables. See `AI-usage-log.md` for the required record of AI assistance and validation.
