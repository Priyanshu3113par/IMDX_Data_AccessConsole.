# Deployment and submission stand-ins

No public URL or screen recording can be truthfully claimed in this environment. No hosting account, deployment credential, or public repository push target was provided. Docker Desktop was available for local Compose verification.

| Deliverable | Status | Evidence / stand-in |
|---|---|---|
| Public frontend URL | Not deployed | No hosting credentials or deployment target are available. |
| Public backend URL | Not deployed | No hosting credentials or deployment target are available. |
| Screen recording | Not supplied | Browser pages were not shared and no recording artifact was provided. |
| Docker Compose | Implemented and runtime-smoke tested | `docker compose config -q` passed; both images built and `docker compose up -d` returned frontend HTTP 200 and backend health OK. |
| `make run` | Implemented and locally verified | GNU Make 3.81 ran `docker compose up --build`, rebuilt/recreated both services, and left the stack healthy. |
| Free-host backend alternative | Unknown | No host account was available to test provider constraints. |

## Reported scores

Local mobile Lighthouse (Chromium, production preview, Lighthouse 12.8.2 performance preset): performance **78**. Lighthouse's performance preset did not report meaningful accessibility/best-practice/SEO category scores in this run, so only performance is reported rather than fabricated.

The Playwright two-owner conflict test passed: exactly one decision returned 200 and the concurrent decision returned 409.


## Repository review addendum

- GitHub metadata reported this repository as **Private** during inspection. The assignment specifically requests a public GitHub repository link; update the repository visibility before submission.
- The latest committed `test-results/.last-run.json` contains `status: passed` and an empty `failedTests` array. The corresponding Playwright spec uses the API request fixture; describe it as an API-level Playwright test, not a browser-driven UI test.
- The checked-in Lighthouse JSON records a local preview performance score of **78/100** at `http://127.0.0.1:4173/`; it is not a public deployment score.
- Generated files currently tracked in Git include the local SQLite database, a Playwright SQLite database under `.tmp/`, Python bytecode under `backend/__pycache__/`, and Playwright last-run metadata. Remove these generated files from the final source repository; adding ignore rules alone does not untrack files already committed.
- The repository's `.gitignore` did not previously ignore Python cache, local SQLite DB files, `.tmp/` or `test-results/`.
