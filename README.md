# IMDX Data Access Console

A React/Cytoscape frontend and FastAPI/SQLite backend for governed dataset access.

## Run locally

```bash
make install
make run
# In a second terminal
npm run dev
```

Open `http://localhost:5173`.

With Docker:

```bash
make run
```

Frontend: `http://localhost:5173`; API: `http://localhost:8000`.

To reseed the local SQLite database:

```bash
make seed
```

Run the automated two-owner Playwright conflict test:

```bash
npm run test:playwright
```

Deployment limitations and stand-ins are documented in [DEPLOYMENT.md](DEPLOYMENT.md).

## Test users

| Role | Name | X-User header |
|---|---|---|
| Consumer | maya.chen | `maya` |
| Consumer | leo.patel | `leo` |
| Owner | iris.jack | `iris` |
| Owner | jack.owner | `jack` |
| Auditor | avery.singh | `avery` |

The frontend role switcher maps to these test identities.

## Deployment warning

The `X-User` header and role switcher use demo identities; they are not authentication. Do not expose this service publicly until real authentication and authorization are in place and CORS is restricted to trusted origins.

## Tests

Start the API, then run:

```bash
npm run test:e2e
```

Set `DAY_SECONDS=5` to use a five-second test day.
