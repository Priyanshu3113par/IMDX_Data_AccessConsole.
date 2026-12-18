# Decisions

## Q1. Authorization
Authorization is enforced in FastAPI dependencies and again in request/decision handlers. `X-User` must identify a seeded user; consumers are restricted to their own `consumer_id`, owners are restricted to datasets where their name is in `owner_team`, and auditors alone can read the global audit export.

Proof: `GET /requests/{id}` rejects a different consumer with 403. Automated and manual tests can call a Maya/Leo request with the opposite consumer identity.

## Q2. Two-owner race
The Python process uses a process-local `decision_lock` plus a conditional SQLite `UPDATE ... WHERE status='pending'`. The first owner to commit wins; the second reads the changed status and receives HTTP 409 with the winning state and actor. The UI refreshes data after SSE and rollback code restores rejected optimistic updates and reports the 409 reason.

## Q3. Graph
Cytoscape uses canvas-like WebGL-compatible rendering and a single static layout pass with `cose`, rather than React rendering every node. Search/focus and neighborhood highlighting operate on Cytoscape elements. 300-node and duplicated 1,000-node performance was not run under Lighthouse/Playwright in this environment; the bottleneck is expected layout time for `cose`, with view updates remaining local to Cytoscape.

## Q4. Live connection loss
EventSource retries every 3 seconds. SSE broadcasts event payloads, and the UI refreshes `/requests` after every event. If a connection is lost for 30 seconds, missed events are recovered by the next successful refresh; state is authoritative from the API rather than reconstructed from SSE.

## Q5. Cuts
- Deployed public hosting was not completed.
- A full Playwright browser suite and Lighthouse run were not completed; a Node HTTP end-to-end conflict test is included.
- The frontend uses a local seeded fallback while calling the API when available.

# AI log
1. An initial generated SQL schema used `TEXT NOT NOT NULL`; I found the SQLite syntax error through `py_compile`-adjacent review and corrected it to `TEXT NOT NULL`.
2. A seed owner for the demo request was originally chosen from an export dataset owned by `yara`/`zane`, while the default owner was `iris`; I checked `graph.json` and changed the seed to `n0061`, whose team contains `iris`.
3. The frontend initially demonstrated conflicts only with a hard-coded request ID; I replaced that with API calls and server-side 409 rollback handling, because client-only conflict logic is unsafe and cannot prove race behavior.

# Requirements table

| Requirement | Status | Evidence |
|---|---|---|
| Seeded roles and server authorization | Implemented | `backend/app.py`, `X-User` |
| Dataset search/filter/pagination | Implemented | `GET /datasets` and catalog UI |
| Request validation and state machine | Implemented | Pydantic models and decision endpoints |
| Race-safe decisions | Implemented | lock + conditional update |
| Test-day expiry | Implemented | `DAY_SECONDS` |
| Append-only audit | Implemented | SQLite triggers and audit endpoints |
| SSE live updates | Implemented | `GET /events` |
| Impact query | Implemented | `GET /datasets/{id}/impact` |
| Role views | Implemented | React UI |
| 1000-node graph | Implemented support; not benchmarked | Cytoscape |
| CSV export | Implemented | `/audit/export` and frontend |

# Stand-ins and assumptions

| Item | Stand-in / assumption |
|---|---|
| Public deployment | Docker/local URL only; no public host credentials were available |
| Authentication | Development `X-User` header is used instead of OAuth/JWT |
| 1,000-node benchmark | Not run; code supports duplicate graph elements but benchmark file is omitted |
| Lighthouse | Not run in this environment |
| Playwright | Node HTTP race test stands in for browser E2E; Playwright not installed |
