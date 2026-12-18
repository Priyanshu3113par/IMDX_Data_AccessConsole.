# Stand-ins, Assumptions and Known Limitations

This document distinguishes the implemented local demonstration from production-ready behavior. It is intentionally explicit about incomplete work.

| Area | Current implementation / stand-in | Limitation and impact |
|---|---|---|
| Public deployment | Local Docker Compose ports are documented (frontend 5173, API 8000). | Public deployment is not completed. No live URL or screen recording is included. |
| Authentication | Seeded demo identities are selected through an `X-User` request header and a frontend role switcher. | This is not authentication. A caller can choose another seeded identity. Do not expose the API publicly as a secured service until a trusted auth mechanism (for example session/JWT from an identity provider) is implemented and validated. |
| CORS | Backend currently configures wildcard origins. | Restrict allowed origins before public deployment; do not use this configuration for a production deployment with real credentials. |
| Database | SQLite database and SQLite triggers are used. | This is an intentional lightweight local setup; it differs from PostgreSQL. SQLite triggers reject UPDATE/DELETE on audit rows, but production durability, migrations and multi-instance concurrency need separate review. |
| Race handling | Process-local Python lock and conditional state check. | Guarantees serialization only within one application process. Multiple workers/replicas need a database transaction/conditional update strategy as the authoritative concurrency control. |
| SSE authorization | EventSource connects with a demo user identifier in the query string. | The event handler currently validates that the user key exists but does not scope events to the user's own requests. All connected subscribers receive broadcast payloads. This should be fixed before public use. |
| Event recovery | SSE reconnects; frontend fetches request state after receiving an event. | There is no durable event ID/replay cursor. Correctness after disconnect depends on a subsequent state refresh; verify the refresh occurs on reconnection, not only after an event arrives. |
| Expiry | Expiry helper is invoked during selected API operations/health checks. | Expiry is not driven by an independent scheduler. If no request/health call occurs, an expired row may remain marked approved until a later operation invokes expiry logic. |
| Impact semantics | Traversal returns transitive downstream IDs and requests attached to those downstream datasets. | Confirm whether requests attached to the selected source dataset should also be counted as affected. No dedicated impact tests were found in the inspected paths. |
| Bulk decision | Frontend issues individual API requests for selected items. | It is not a single atomic batch. UI needs per-request completion/failure feedback and must preserve failed selections/results rather than reporting blanket success. |
| Frontend fallback | Seeded local request/audit arrays are initialized and optimistic local state changes are made before API completion. | If API calls fail, local demo state may remain and appear successful. Keep the fallback clearly labelled and do not treat local-only changes as server-persisted. |
| Role selection | UI switches between consumer/owner/auditor demos. | This is a demo convenience rather than identity verification. Consumer surfaces currently assume Maya in parts of the request view. |
| Graph performance | Cytoscape renders the 300-node supplied graph (300 nodes, 573 edges). | 1,000-node duplication benchmark and measured performance report are not present. |
| Accessibility | Some semantic dialog attributes and `aria-live` status are present. | Full keyboard/focus-management and screen-reader testing are not evidenced. |
| E2E testing | Node HTTP conflict test and Playwright spec are checked in. | Do not claim Playwright passed without a recorded run. The Node script is HTTP-level integration testing, not browser UI E2E. |
| Lighthouse | Local Lighthouse JSON report is checked in; `DEPLOYMENT.md` reports performance 78. | It targets localhost, not a deployed site. Do not claim the score measures a public deployment. |

## Assumptions

1. The five seeded users represent the required two consumers, two owners and one auditor for local evaluation.
2. The supplied `public/graph.json` is the canonical graph source and is not intentionally edited by the application.
3. `DAY_SECONDS` scales the duration unit for fast expiry tests; default value represents a real day as 86,400 seconds.
4. This repository is a time-boxed take-home prototype, not a production-ready identity or data-security service.

## Recommended follow-up fixes

1. Replace `X-User` with real authentication; derive identity and role only from a verified server-side session/token.
2. Restrict CORS and authorize each SSE stream; send consumers only events for their own requests (owners/auditors according to explicit policy).
3. Make concurrency protection database-atomic across processes and instances.
4. Add durable expiry scheduling and a reconnection snapshot/resync path.
5. Make bulk decision results visible per request and avoid retaining local optimistic success after network failure.
6. Run the 1,000-node benchmark and full accessibility/keyboard checks; record actual results.


## Additional repository hygiene and review findings

- The repository was **Private** when inspected, while the assignment asks for a public GitHub repository. Change visibility to Public before submitting the form.
- The current Git tree includes generated artifacts: `data/imdx.sqlite3`, `.tmp/playwright.sqlite3`, `backend/__pycache__/app.cpython-314.pyc`, and `test-results/.last-run.json`. These should not be part of the final source submission. Add ignore rules and remove already tracked generated files from Git before the public push.
- The existing `.gitignore` did not include Python bytecode, SQLite runtime database files, `.tmp/`, or `test-results/` at the time of inspection.
- The impact endpoint currently makes a separate edge query for each node visited by its breadth-first traversal, rather than using a recursive CTE or batched edge fetch. This does not satisfy the assignment's no-N+1 condition.
- The impact endpoint queries approved requests only for downstream dataset IDs and does not include active requests on the selected dataset itself.
