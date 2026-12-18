# IMDX Data Access Console

**Public frontend demo:** https://imdx-data-access-console.vercel.app

The Vercel deployment is frontend-only. The FastAPI backend is available for local execution with Docker Compose; the public Vercel site does not host the API or persistent backend database. API-dependent actions should therefore be treated as demo-only on the public site.

A role-based data access workflow prototype with a React + TypeScript + Cytoscape frontend and a FastAPI + SQLite backend.

## Run locally

### Docker Compose (recommended)

Requirements: Docker Desktop / Docker Engine with Docker Compose, and GNU Make.

```bash
make run
```

Open:
- Frontend: http://localhost:5173
- Backend health: http://localhost:8000/health

Stop the stack with `Ctrl+C`. The SQLite database is stored in the named Docker volume.

### Run without Docker

Install Python dependencies and Node packages:

```bash
make install
```

Start the backend in one terminal:

```bash
make run-local
```

Start the frontend in a second terminal:

```bash
npm run dev
```

Open http://localhost:5173.

To recreate the local SQLite database and seed it from `public/graph.json`:

```bash
make seed
```

To run the HTTP-level two-owner conflict test against a running API:

```bash
npm run test:e2e
```

To run the Playwright test defined in `tests/two_owner_conflict.playwright.spec.ts`:

```bash
npm run test:playwright
```

The Playwright spec uses Playwright's API request fixture to exercise simultaneous owner decisions; it is not a browser-interaction test of the frontend. The `playwright.config.ts` starts a temporary backend and Vite server for the test.

Set `DAY_SECONDS=5` to make one simulated day last five seconds in local testing. The default is 86,400 seconds.

## Demo identities

The backend accepts the following seeded demo identity keys through the `X-User` header:

| Role | Display name | Demo key |
|---|---|---|
| Consumer | maya.chen | `maya` |
| Consumer | leo.patel | `leo` |
| Owner | iris.jack | `iris` |
| Owner | jack.owner | `jack` |
| Auditor | avery.singh | `avery` |

The current frontend role switcher maps Consumer to Maya, Owner to Iris and Auditor to Avery. Jack and Leo are available for API-level testing; the frontend does not currently provide a separate identity selector for each seeded user.

## Important security warning

These are demo identities, not passwords or authenticated accounts. The `X-User` header is caller-controlled, and the current SSE implementation broadcasts events to every subscriber. CORS is configured with wildcard origins. **Do not expose this service publicly or use real/private data until real authentication, event authorization/filtering and trusted CORS origins are implemented and tested.**

## Documentation

- [Technical decisions](decisions.md)
- [Requirements and evidence matrix](requirements.md)
- [Stand-ins, assumptions and known limitations](stand-ins-and-assumptions.md)
- [AI usage log](AI-usage-log.md)
- [Deployment notes](DEPLOYMENT.md)

The supplied graph is kept at `public/graph.json` and is loaded by the frontend and ingested by the backend on database initialization.
