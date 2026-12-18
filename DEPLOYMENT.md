# Deployment and Submission Status

## Public frontend

**Live URL supplied after Vercel Production deployment:** https://imdx-data-access-console.vercel.app

The Vercel deployment success screen showed the project as "Deployed to Production". The URL above was supplied by the project owner. It has been added here as the public frontend address; independent HTTP verification was unavailable during this documentation update.

The deployment is **frontend-only**:
- Frontend: React + Vite static build, served from the `dist` output directory on Vercel.
- Backend: FastAPI is not deployed to Vercel; it remains available for local Docker Compose execution.
- Database: SQLite is local to the backend and is not connected to the public Vercel frontend.
- Graph: `public/graph.json` is a static frontend asset and should load from the deployed site.
- API calls to `/api/*` have no hosted backend on this deployment. Seeded demo screens may render, but request submission, owner decisions, server-side audit refresh, SSE updates and the impact API are not available as persisted public workflows.

## Local run configuration

The repository includes `docker-compose.yml`, `Dockerfile`, `backend/Dockerfile`, `Makefile` and `.env.example`.

The documented local endpoints are:
- Frontend: http://localhost:5173
- Backend health: http://localhost:8000/health

Run the full local stack with:

```bash
make run
```

Re-run this command from a clean clone before final submission and retain the terminal output as evidence. This documentation update did not execute Docker on the project owner's machine.

## Automated conflict test

- Test files: `tests/two_owner_conflict.mjs` and `tests/two_owner_conflict.playwright.spec.ts`.
- The Playwright spec issues concurrent API requests using Playwright's `request` fixture and asserts HTTP 200 and HTTP 409.
- The generated `test-results/.last-run.json` artifact has been removed from the tracked repository during cleanup. The Playwright test source remains checked in; rerun it and retain the terminal/report output locally if fresh evidence is required.
- This is API-level Playwright coverage, not a browser-driven UI interaction test.
- Re-run `npm run test:playwright` from a clean checkout and retain the report/output.

## Lighthouse mobile report

The committed `lighthouse-mobile.json` records:
- Lighthouse version: **12.8.2**
- Fetch time: **18 December 2026, 04:04:21 UTC**
- URL: `http://127.0.0.1:4173/` (local production preview)
- Mobile performance score: **78/100**

This is a local preview measurement, not a score for the public Vercel deployment. Re-run Lighthouse against the deployed URL if you have time and retain that report separately.

## Submission status

| Deliverable | Status | Notes |
|---|---|---|
| Public GitHub repository | Public at last metadata check | GitHub repository metadata reported visibility as `public` during this update. |
| Public frontend URL | Deployed to Vercel Production | https://imdx-data-access-console.vercel.app |
| Public backend URL | Not deployed | Local Docker Compose backend only. |
| Screen recording | Not supplied | Not required when the public frontend URL is supplied, but a recording can help demonstrate API-dependent flows that only work locally. |
| `decisions.md` | Present at repository root | Describes implementation and limitations. |
| `.env.example`, Makefile, Docker Compose | Present | Verify clean-clone run before submission. |
| Requirements and stand-ins tables | Present | `requirements.md` and `stand-ins-and-assumptions.md`. |
| AI usage log | Present | `AI-usage-log.md`; ensure all examples accurately reflect the actual development history. |

## Security and behavior limitations

The public frontend is a demonstration only. The local backend currently uses caller-controlled `X-User` demo identities, wildcard CORS, and an SSE endpoint that broadcasts events to all subscribers. Do not expose the backend publicly as a secure service until real authentication, per-user event authorization and trusted CORS origins are implemented and tested.
