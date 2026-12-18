# AI Usage Log — IMDX Data Access Console

This log records AI-assisted development work and the checks used to validate suggestions. The examples below are based on the development notes already present in `decisions.md`; they should be retained only if they accurately describe the work actually performed by the submitter. Add the actual tool/date/prompt details where available.

## Example 1 — Invalid SQL declaration

- **Area:** SQLite schema initialization.
- **AI output/problem:** An initial generated schema contained the invalid declaration `TEXT NOT NOT NULL`.
- **How the issue was identified:** Reviewing the generated schema and checking it against SQLite's column-constraint syntax exposed the duplicated `NOT`.
- **Action taken:** The declaration was corrected to `TEXT NOT NULL` before relying on the schema.
- **Validation/evidence:** The current schema in `backend/app.py` uses valid `TEXT NOT NULL` declarations. Preserve the terminal/test evidence if available.

## Example 2 — Incorrect owner-team assumption in seed data

- **Area:** Choosing a dataset for the owner conflict demonstration.
- **AI output/problem:** An initial proposed seed request used a dataset owned by a different pair of people than the owner account expected to act on it.
- **How the issue was identified:** The dataset's `owner_team` in the supplied graph was checked against the seeded owner identity.
- **Action taken:** The seed dataset was changed to `n0061`, whose owner team includes `iris` and `jack`.
- **Validation/evidence:** `backend/app.py` seeds request `req_1004` for `n0061`; the conflict test also creates a request for `n0061`.

## Example 3 — Client-only conflict behavior

- **Area:** Owner decision flow.
- **AI output/problem:** An early UI approach used a fixed/hard-coded request identifier and local state to represent an approval conflict. A client-only result would not establish that the backend prevents two concurrent decisions.
- **How the issue was identified:** The behavior was compared with the assignment's requirement that two simultaneous owner actions produce one success and one HTTP 409 response.
- **Action taken:** The owner decision flow was connected to the API and the backend performs the state check while holding a process-local lock; the UI restores the prior request state when the API rejects the decision.
- **Validation/evidence:** `tests/two_owner_conflict.mjs` and `tests/two_owner_conflict.playwright.spec.ts` exercise concurrent owner decisions. Do not claim the Playwright spec passed unless you have run it and retained the result.

## AI-use boundaries

AI was used as an assistance tool for drafting, debugging and reviewing implementation ideas. The submitted author remains responsible for understanding every line, validating behavior, and disclosing any untested parts. No AI-generated test result, performance measurement or deployment status should be represented as a result unless it was actually run and observed.


## Main AI-assisted work areas

The retained project prompt under `.bolt/prompt` records design guidance for a distinctive, fully featured React/Tailwind interface and a preference to avoid unnecessary UI packages. The development notes in the original `decisions.md` also record AI-assisted debugging of the SQL schema, checking seeded owner-team consistency against the supplied graph, and revising conflict handling from local-only behavior to backend API calls. In addition, AI assistance was used for implementation/review of the frontend/backend structure and preparation of submission documentation. This is a summary of the retained evidence, not a verbatim transcript of every prompt. Add specific dates/tool names or remove any category that does not reflect your actual work.
