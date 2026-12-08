# Eventide — Test Table

Rows are added when each module is completed. "Actual" is the observed result of the automated test run named in "Test". Server tests: `cd server && npm test` (Jest + Supertest, Neon `test` branch). Client tests: `cd client && npm test` (Vitest + React Testing Library).

## Module 0 — Foundations (run 2026-12-08: server 60/60 passed, client 14/14 passed)

| ID | Case | Input | Expected | Actual | Result | Test |
|---|---|---|---|---|---|---|
| T0-01 | Malformed JSON body | `POST` with body `{"name": ` | 400 `VALIDATION_FAILED` "The request body is not valid JSON." | 400 with that message | Pass | server `api/errorHandling` |
| T0-02 | Oversized body | JSON body of 120 kB (limit 100 kB) | 400 "The request body is too large." | 400 with that message | Pass | server `api/errorHandling` |
| T0-03 | Unexpected server error | Route throws `TypeError` | 500 generic message, no internal text, error logged | 500 "Something went wrong. Please try again.", logged | Pass | server `api/errorHandling` |
| T0-04 | Server survives a crash in a request | Request after T0-03 | 200 normal response | 200 | Pass | server `api/errorHandling` |
| T0-05 | Database unique violation | pg error `23505` | 409 `CONFLICT`, no SQL text | 409, no SQL text | Pass | server `api/errorHandling` |
| T0-06 | Database unreachable | pg error `ECONNREFUSED` | 503 `SERVICE_UNAVAILABLE` | 503 | Pass | server `api/errorHandling` |
| T0-07 | Unknown API route | `POST /api/nothing-here` | 404 `NOT_FOUND` with request ID | 404 with request ID | Pass | server `api/system` |
| T0-08 | Health check reaches database | `GET /api/health` | 200, `btree_gist_installed: true` | 200, true, PostgreSQL 18.7 | Pass | server `api/system` |
| T0-09 | Security headers | `GET /api/health` | `nosniff` set, no `X-Powered-By` | as expected | Pass | server `api/system` |
| T0-10 | Venue-clash constraint shape (BR-01 groundwork) | Bookings 09–12, then 12–13, then 10–13 in same venue | 12–13 accepted, 10–13 rejected `23P01` | as expected | Pass | server `db/foundation` |
| T0-11 | Settings date rule | Convention end before start | Rejected; mapped to 422 with readable message | 422 "The convention must end on or after its start date." | Pass | server `db/foundation` |
| T0-12 | Transaction rollback (NFR-09) | Update then throw inside `withTransaction` | No change stored | Row unchanged | Pass | server `db/foundation` |
| T0-13 | SQL injection text as data (NFR-04) | `1; DROP TABLE app_settings; --` as a parameter | Treated as plain text; table intact | Text returned; table intact | Pass | server `db/foundation` |
| T0-14 | Field validation message | `email: "nope"` | 400 with `fields.email` message | `email: must be a valid e-mail` | Pass | server `unit/middleware` |
| T0-15 | Rate limit (FR-CHAT-07 shape) | 6 hits in 10 s, limit 5 | 6th refused with `Retry-After` | Refused, 429 error with header | Pass | server `unit/middleware` |
| T0-16 | Client error shape | API returns 409 with `details.field` | `ApiError` with `fieldErrors.startsAt` | as expected | Pass | client `apiClient` |
| T0-17 | Session expired | API returns 401 while logged in | Token cleared, app notified | Token cleared, listener called once | Pass | client `apiClient` |
| T0-18 | Offline | `fetch` rejects | "You appear to be offline…" | as expected | Pass | client `apiClient` |
| T0-19 | Page crash | Component throws while rendering | Recovery message + "Reload page", not blank | as expected | Pass | client `ErrorBoundary` |
| T0-20 | API down on start page | `/api/*` returns 503 | Alert with message and reference ID | as expected | Pass | client `App` |
