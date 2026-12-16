# Progress Log

One row is added every week (CEP Git rules). Commit links point to the main commit of that week's work.

| Week | Date | Work done | Who | Problems | Next step | Commit |
|---|---|---|---|---|---|---|
| 1 | 25 Nov 2026 | Repository created with README, .gitignore and folder skeleton. SRS v1.0 (numbered FRs, NFRs, use cases, constraints) and SDS v1.0 (architecture, class design, ERD, UI, error handling) added to `docs/`. Low-fidelity wireframes (9 screens) and PlantUML diagram sources added. Event chat module added to scope as requested at proposal approval. | Shaheer Zaib (SDS: architecture, database, error handling; diagrams), Fahad Ali Khan (SRS; wireframes; UI design) | Deciding between WebSockets and SSE for chat; chose SSE + REST so chat reuses the same auth, validation and error handling. | Week 2: database schema and seed script, Express skeleton with auth and roles, React layout and login pages. | https://github.com/shaheer-zaib-shah/Eventide/commit/707c72eaaf099c98dbf6061e3e3bfded723c701f |

## Detailed work log

Every change made to the project: what was done, why, and what was verified. Newest entries at the bottom. Secrets are never written here.

---

## 2026-12-08 — Session 1: project context, environment, Neon database

### 1. Read the project documents
- Read the three PDFs in `CONTEXT/`: `NASCON_Project_Proposal_Final.pdf`, `Eventide_SRS.pdf` (v1.0), `Eventide_SDS.pdf` (v1.0). The `.docx` copies were skipped (same content).
- These are the source of truth: React + Express + PostgreSQL, five roles, 10 modules (7 core, 3 extended), layered server (routes → controllers → services → repositories), business rules BR-01..15, error format `{ error: { code, message, details, requestId } }`.

### 2. Created the environment files
- `server/.env` (git-ignored): `NODE_ENV`, `PORT=5000`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, a randomly generated `JWT_SECRET`, `JWT_EXPIRES_IN=8h`, `BCRYPT_COST=10`, `CLIENT_ORIGIN=http://localhost:5173`, `SEAT_HOLD_HOURS=48`, `TZ=Asia/Karachi`.
- `server/.env.example` (committable): the same keys without secret values.
- Placed in `server/` (not the repo root as the SDS folder tree shows) so database secrets stay away from the Vite client.
- Verified with `git check-ignore` that `server/.env` is ignored.

### 3. Connected the project to Neon (instructions supplied by Neon's onboarding prompt)
- Installed the Neon CLI globally: `npm i -g neon@latest` → version 9.15.3.
- `neon init -y --org-id org-patient-mountain-77564378 --project-id wandering-glitter-95907062 --branch production --services postgres`
  - Created `neon.ts` (Neon config file), root `package.json` / `package-lock.json` (`@neon/config`, `@neon/env`), and added `.neon` to `.gitignore`.
  - Installed the Neon plugin (Neon MCP server + 7 Neon agent skills, user-level).
  - Its automatic browser sign-in timed out, so `neon login` was run and the user approved it in the browser.
- `neon deploy` → branch `production` already matched the config; pulled 5 variables into `.env.local` (git-ignored): `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX`.
- Copied `DATABASE_URL` (pooled, `-pooler` host) and `DATABASE_URL_UNPOOLED` (direct, for migrations) into `server/.env` without printing them.
- Changed `sslmode=require` → `sslmode=verify-full` (same strict TLS behaviour, removes a `pg` deprecation warning).

### 4. Wired the database into the server (first server code)
- Driver choice: `pg` (node-postgres) with a connection pool — recommended by the Neon skill for a long-running Node server and specified in SDS §8.2.
- New files:
  - `server/package.json` — dependencies `express@4`, `pg`, `dotenv`; scripts `start`, `dev`, `build`.
  - `server/src/db/pool.js` — one shared pool (max 10, 10 s connect timeout for Neon cold starts, idle errors logged instead of crashing).
  - `server/src/app.js` — `GET /api/health` runs a real query on Neon; returns 503 in the SDS error format if the database is unreachable.
  - `server/src/server.js` — loads `server/.env`, listens on port 5000.
- `npm run build` is a syntax check (`node --check`) of all `src/` files — plain JavaScript has nothing to compile.

**Verified:**
```
> npm run build
build ok

Eventide API listening on http://localhost:5000
GET /api/health → HTTP 200
{"status":"ok","db":{"database":"neondb","server_version":"18.7","btree_gist_available":true}}
```

**Findings:**
- Neon runs PostgreSQL 18, while SRS §2.4 / NFR-17 say 16 → docs should be updated.
- `btree_gist` (needed for the venue-clash exclusion constraint) is available; the schema script must `CREATE EXTENSION btree_gist`.
- `git status` shows the proposal/SRS/SDS files deleted from `docs/` and an untracked `CONTEXT/` folder — to be resolved by the team.

### 5. Checked Neon agent tooling (second Neon onboarding prompt)
- Fetched the Neon skill from `https://neon.com/.well-known/agent-skills/neon/SKILL.md` and its getting-started reference.
- Checked: CLI signed in; `.neon` links the project to `production`; Neon plugin `neon-postgres@neon` enabled; it provides the Neon MCP server (`https://mcp.neon.tech/mcp`, OAuth, no key on disk); `neon skills status --global` → all 7 skills up to date.
- **No changes made**: everything was already installed by `neon init` in step 3, and Neon's guide says not to also run `neon mcp` / `neon skills` when the plugin is installed (it would duplicate them).
- Open item: the MCP server has not been signed in yet (optional; the CLI already covers the same tasks).

### 6. Started the detailed work log
- Started the detailed work log in `PROGRESS_LOG.md` (below the weekly table). From now on every change in the project is recorded here.

**Nothing has been committed to git yet.**

### 7. Committed the setup work
- Created branch `chore/neon-db-setup` (feature work stays off `main`, CEP rule C-07).
- Commit `eb092d4` "Connect server to Neon PostgreSQL with a pg pool and health check": `.gitignore`, `neon.ts`, root `package.json`/lock, `PROGRESS_LOG.md`, `server/.env.example`, `server/package.json`/lock, `server/src/`.
- Checked before committing: no `.env`/`.env.local` files and no connection strings staged.
- Left out on purpose: the deleted files in `docs/` and the untracked `CONTEXT/` folder (team decision). Not pushed yet.

### 8. Wrote the implementation plan
- Added `docs/IMPLEMENTATION_PLAN.md`: 12 phases from SRS/SDS — Phase 0 foundations (schema, error handling, repositories, middleware, React shell), then M1 users, M2 events/venues (with the planned VenueScheduler refactoring), M3 registration, M4 payments, M7 live updates (before judging/chat, which depend on it), M5 judging, M6 chat, M8 sponsorship, M9 accommodation + M10 reports, **dashboards near the end** (Phase 10, on real data; a simple per-role home page until then), Phase 11 testing and delivery.
- Awaiting approval before committing it.

### 9. Checked the plan against the proposal and changed the testing approach
- Compared `docs/IMPLEMENTATION_PLAN.md` with every section of the proposal. Gaps found and fixed in the plan:
  - Stored procedures were missing (proposal §4 requires procedures *and* functions) → added to Phase 0.
  - UI tests were missing (Fahad's responsibility in §8) → Vitest + React Testing Library added.
  - Hi-fi prototype was only at the end, but §8 schedules it for weeks 2–3 → started in Phase 0.
  - Demographics report missing (§2) → added to Phase 9.
  - Live room availability missing (§3) → added to Phase 9.
  - `getDashboard()` override missing (§6) → added to the User hierarchy in Phase 1.
  - Schedule-change notifications (§3) → created in Phase 2, pushed live from Phase 5.
  - No mapping to the proposal timeline → added a week-by-week table.
- Decision (user): **test at the completion of each module**, not at the end. Every phase now ends with its own test files and a test run; Phase 11 only consolidates the test table and bug log.
- Saved the testing rule in the project notes alongside the earlier logging rule.

### 10. Plan finalised: module by module
- Decision (user): build **one module at a time, completely** — its database, backend and UI, then its tests — before starting the next. The proposal's split (Fahad = UI, Shaheer = server) no longer applies; both work on whole modules.
- Rewrote `docs/IMPLEMENTATION_PLAN.md` as Modules 0–11, each with Database / Backend / UI / Tests steps.
- Database now grows per module: one numbered SQL file per module in `database/schema/` (+ seed files), applied by `npm run db:reset`; combined into `database/schema.sql` at delivery (the proposal's single creation script).
- Saved the rule in the project notes.

---

## 2026-12-08 — Module 0: Foundations

Branch `feature/module-0-foundations` (from `chore/neon-db-setup`).

### Neon branches for development and testing
- Created Neon branches `dev` and `test` (copies of `production`, no expiry). `server/.env` now points to `dev`, new `server/.env.test` points to `test` (both git-ignored; written without printing secrets). Tests wipe and rebuild `test` on every run, so they never touch development data.
- `ALLOW_DB_RESET=true` only in those two files: the reset script refuses to run anywhere else.
- Removed `SEAT_HOLD_HOURS` from the env files: the seat-hold time is an Admin setting stored in the database (SRS FR-REG-01).

### Database
- `database/schema/000_foundation.sql`: `btree_gist` extension, shared `fn_touch_updated_at()` trigger function, `app_settings` single-row table (convention name/dates, seat-hold hours) with check constraints and `trg_touch_updated_at`.
- `database/seed/000_settings.sql`: NASCON 2027, 1–7 March 2027 (placeholder dates; Admin edits them later), 48 h hold.
- `server/scripts/db-reset.js` (`npm run db:reset`, `npm run db:reset:test`): drops the schema and applies every schema + seed file in order, in one transaction, over the direct connection.

### Backend
- Config: `src/config/env.js` (loads `.env` or `.env.test`, fails fast on missing keys).
- Errors: `AppError` (private status/code/details, `toResponse()`) + `ValidationError` 400, `AuthError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409, `RuleViolationError` 422, `RateLimitError` 429, `ServiceUnavailableError` 503; `DbErrorMapper` (23505/23P01 → 409, 23503/23502/22P02 → 400, 23514 → 422, connection/quota → 503, named-constraint messages).
- Middleware: `requestId`, `asyncHandler`, `validate` (zod schemas → field messages), `rateLimit` (`SlidingWindowLimiter`, `Map<key, timestamps[]>`), `errorHandler` + `notFound` (bad JSON, too-large bodies, DB errors, generic 500 with request ID).
- Layers: `BaseRepository` (`query`, `findById`, `findAll`, `withTransaction` with rollback, identifier check) → `HealthRepository`, `SettingsRepository`; `ConventionSettings` model; `HealthService`, `SettingsService`; `SystemController`; `systemRoutes`; `container.js` wires repositories → services → controllers (injectable for tests).
- `app.js` (`createApp`): helmet, CORS for the client origin only, 100 kB JSON limit. `server.js`: last-resort error logging and graceful shutdown.
- Endpoints: `GET /api/health`, `GET /api/settings/convention`.
- Tooling: ESLint (flat config), Jest + Supertest, `npm run build` = syntax check of all files.

### Frontend (non-visual only)
- Hand-written Vite + React 19 app (no template, per C-08): `apiClient` + `ApiError` + `tokenStore`, `AuthContext`, `ErrorBoundary` around every page, React Router (v8), temporary start page showing API/database status, not-found page. Vite proxies `/api` to Express.
- **Deferred to Module 1 with the user's design choice:** layout (top bar, side menu), form fields, tables, toasts.
- Tooling: ESLint with React hooks rules, Vitest + React Testing Library + jsdom.

### Tests (module complete)
- Server: **60/60 passed** (5 suites: error classes + DB mapper, validate + rate limit, error handler over HTTP, real app on Neon `test`, schema + BaseRepository on Neon `test`).
- Client: **14/14 passed** (api client, error boundary, app routes).
- Lint clean on both; `server npm run build` → "build ok: 23 files checked"; `client npm run build` → built.
- End to end: Express + Vite dev server together; `/api/settings/convention` and `/api/health` through the Vite proxy → 200, unknown route → 404 in the error format.
- First server run had 1 failure: a wrong expectation in my own test (assigning to a getter-only property only throws in strict mode). Test corrected; not an application bug.
- Added `docs/TEST_TABLE.md` (20 Module 0 rows) and `docs/BUG_LOG.md` (empty so far).

## 2026-12-08 — Module 0 merged; branch-per-module rule

- Pushed `feature/module-0-foundations`, merged it into `main` with `--no-ff` ("Merge Module 0: foundations", dfd0f37) and pushed `main`. Re-ran both test suites on `main`: server 60/60, client 14/14.
- **New rule (user):** every module gets its own branch `feature/module-N-<name>` from `main`, pushed at the start; when the module's tests pass it is merged into `main` with `--no-ff`, tests are re-run on `main`, `main` is pushed, and the next module's branch is created. `main` must always work. Saved in the project notes.
- `gh` (GitHub CLI) is not installed, so merges are done locally with git instead of GitHub pull requests.
- Created and pushed `feature/module-1-users`.

## 2026-12-08 — Module 1: User Management (DB + backend + client logic)

### Database
- `database/schema/010_users.sql`: enums `user_role`, `gender_t`; `users` table (bcrypt hash, role, participant fields gender/university/phone, sponsor `company_name`, `is_active`, `failed_logins`, `locked_until`, timestamps). Checks: name not blank, e-mail format, participant fields required for participants, company required for sponsors. Unique index on `lower(email)` (case-insensitive unique e-mail), index on `(role, created_at)`, `updated_at` trigger. (Files are numbered 000, 010, 020… so later modules can slot in between.)
- Admin seed (SRS 2.3): `db-reset.js` creates the Admin account from `SEED_ADMIN_*` keys in the env file, hashing the password with bcrypt, so no password is ever in Git. Keys added to `.env`/`.env.test` (random passwords, not printed) and documented in `.env.example`.

### Backend
- New packages: `bcryptjs` 3, `jsonwebtoken` 9.
- Models (`src/models/users/`): abstract `User` (private fields; `can()`, `verifyPassword()`, `isLocked()`, `toPublicJSON()` without hash or lock data) and `Admin`, `Organizer`, `Participant`, `Judge`, `Sponsor`, each overriding `permissions()`, `getDashboard()` (SDS 6.2 menus) and `canJoinChat(event, ctx)` (BR-11). `UserFactory.fromRow()` picks the subclass from the role. `permissions.js` lists permission names.
- `UserRepository`: find by e-mail (case-insensitive), create, atomic failed-login counter (one SQL statement, safe under parallel attempts; lock after 5 for 15 min), reset counter, profile update (whitelisted columns), password update, activate/deactivate, admin search with literal `%`/`_` and paging.
- Services: `PasswordHasher` (bcrypt cost 10), `TokenService` (HS256 JWT, 8 h, user ID + role; expired vs invalid messages), `AuthService` (sign-up Participant/Sponsor only, staff creation Organizer/Judge, login order lock → password → active, same message for unknown e-mail and wrong password with equal timing, `authenticateToken` re-reads the user so a deactivated account is shut out at once), `UserService` (per-role editable profile fields, change password with current-password check, list, deactivate with "not yourself" rule). `SettingsService.updateConvention`.
- Middleware `auth.js`: `authenticate` (Bearer JWT → `req.user` as the right subclass), `authorize(...roles)`.
- Validation (`src/validation/userSchemas.js`, zod): sign-up (password ≥ 8 with letter + digit, role-specific required fields), login, staff, profile (strict: unknown fields refused), password, list query, status, convention settings.
- Endpoints: `POST /api/auth/signup`, `POST /api/auth/login` (+ per-IP rate limit 30/min), `GET/PATCH /api/users/me`, `POST /api/users/me/password`, admin `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id/status`, admin `PUT /api/settings/convention`.
- `DbErrorMapper`: messages for the new users constraints. `app.js`: `trust proxy` loopback so rate limiting sees the real client behind the Vite proxy.

### Client (logic only; visuals wait for the design choice)
- `api/usersApi.js` (auth, profile, admin calls; home path per role), `AuthContext` now holds the user and role menu, checks a saved token with `/users/me` on start, `login()`/`logout()`/`refreshUser()`. `components/RequireAuth.jsx` route guard (not logged in → `/login`, wrong role → own home).

### Tests
- First run: 131/133 — 2 account-lock tests failed. **Real bug B-01** (see BUG_LOG): lock time compared across two clocks (Neon vs this PC). Fixed by letting the database report seconds left on the lock. Re-run: **server 133/133**, **client 18/18**, lint clean, both builds OK.
- `docs/TEST_TABLE.md`: rows T1-01 … T1-29.

### Still to do in Module 1
- Visual pages: S1 login / sign-up, profile + change password, admin users page, admin settings, per-role home pages, app layout (top bar + role menu). Waiting for the user's design choice. Module 1 is merged into `main` only after these are built and tested.

## 2026-12-08 — Module 1: login / sign-up design (design canvas)

- Made a private design canvas "Eventide login and sign-up" with two linked, clickable artboards: **Log in** and **Sign up**. No design system existed in the account, so the look is new: dusk navy `#17192E` brand panel, amber accent `#E0A23B` (focus rings, highlights), warm off-white page `#F6F5F1`, Space Grotesk headings + Inter body.
- The screens follow the API already built: same error text ("Invalid email or password"), sign-up only as Participant or Sponsor (role cards switch the fields: participant → gender, university, phone; sponsor → company, optional phone), the password rule shown under the field, and the note that Admin creates organizer/judge accounts.
- Waiting for the user's feedback on the design before building it in React.

## 2026-12-08 — Module 1: remaining page designs (design canvas)

- Second private canvas "Eventide Module 1 pages", same look as the login canvas, four clickable artboards:
  - **App layout + home**: navy top bar (logo, NASCON 2027, user name + role linking to profile, Log out) and a white side menu built from each role's menu (SDS 6.2, same lists as `getDashboard()`); a `role` tweak switches between all five roles. Home = welcome line, three shortcut cards, and a note that the dashboard fills in later (real dashboards are Module 10).
  - **My profile**: read-only email/role/gender, editable name, university, phone; change-password card with the server's "Current password is incorrect." error state.
  - **Admin: users**: search + role + status filters, table (name/email, role, status badge, joined, Activate/Deactivate; no button on the admin's own row), paging, and a "New organizer or judge" form.
  - **Admin: convention settings**: name, start/end dates, seat-hold hours (1–168) with the date-order error state.

## 2026-12-08 — Module 1: screens built in React (module complete)

- Design approved by the user. Fixed the canvas "date error" state: with the error switched on, the end date now shows 25 Feb 2027 (before the 1 Mar start), so the message matches the dates.
- `client/src/styles/app.css`: the design's tokens and classes (navy, amber, off-white; Space Grotesk + Inter loaded in `index.html`). Works at phone width (menu stacks, tables scroll, two-column fields become one).
- Shared pieces: `components/ui.jsx` (Logo, TextField with label/hint/error wired for screen readers, SelectField, ErrorAlert, SavedNote, date formatting), `AuthShell` (brand panel + Log in / Sign up tabs), `AppLayout` (top bar with convention name, user + role → profile, Log out; side menu from the server's role menu), `hooks/useConvention`.
- Pages: `LoginPage` (session-expired note, server errors, goes back to the page the user wanted), `SignupPage` (Participant/Sponsor cards switch the fields, sends only that role's fields, logs in straight after), `HomePage` (per-role welcome + three shortcuts; real dashboards in Module 10), `ProfilePage` (fixed email/role/gender, per-role editable fields, sends only changes; change password with repeat check), `AdminUsersPage` (search/role/status filters, paging, activate/deactivate, "You" on own row, create organizer/judge), `AdminSettingsPage` (name, dates, seat-hold hours, date-order check), `NotFoundPage` (inside the app frame when logged in).
- Routes (`App.jsx`): `/` → role home or `/login`; `/login`, `/signup`; guarded `/admin|organizer|participant|judge|sponsor` homes, `/profile`, admin-only `/admin/users`, `/admin/settings`; the Module 0 status page moved to `/status`.
- Added dev dependency `@testing-library/user-event`.

### Tests
- Client: new `src/pages/pages.test.jsx` (16 tests against a fake API). Lint flagged a `setState` inside an effect on the users page; rewrote loading so it is worked out from which request the results answer. **Client 34/34**, lint clean, build OK.
- End to end with the real API and Vite proxy on the dev database: admin login, sign-up, login, profile edit, admin search, deactivate → old token refused ("Account disabled"). All as expected.
- `docs/TEST_TABLE.md`: rows T1-30 … T1-39.

## 2026-12-08 — Module 1 merged; Module 2 branch

- Merged `feature/module-1-users` into `main` with `--no-ff` ("Merge Module 1: user management", 4229d9c). On `main`: server 133/133, client 34/34, both lints clean, client build OK. Pushed `main`.
- Created and pushed `feature/module-2-events` (Events & Venue Scheduling).

## 2026-12-08 — Fix: Eventide is a multi-event platform, not one convention

- **User decision:** remove "NASCON" (the project's earlier name) everywhere, and stop treating Eventide as a site for one convention. Organizers list many independent events; participants register for any of them. The SRS's convention-date rules (FR-EV-02, FR-ACC-01) are dropped/replaced (see "Scope decision" in `docs/IMPLEMENTATION_PLAN.md`).
- Done on branch `fix/multi-event-settings` (from `main`, since it changes code already merged).
- Database: `app_settings` now holds only `seat_hold_hours` (+ single-row and 1–168 checks); convention name/date columns and their date-order check removed; seed inserts 48 h. Dev database rebuilt.
- Server: `ConventionSettings` → `PlatformSettings` (seat-hold hours only); endpoints are now `GET /api/settings` and admin `PUT /api/settings` (`{ seatHoldHours }`, strict: other fields refused); convention constraint message removed from `DbErrorMapper`.
- Client: removed the convention name from the top bar, the "NASCON 2027 · Bahria University" lines and "convention" wording from login, sign-up, home and profile; page title is now "Eventide". Admin **Settings** page shows only the seat-hold time. `/status` checks only API health. `useConvention` → `usePlatformSettings`.
- Tests updated for the new settings (and to check no convention fields remain): **server 137/137**, **client 35/35**, lints clean, client build OK.

## 2026-12-08 — Module 1 follow-ups

- Added the missing client test for FR-UM-09: when the server rejects the token mid-session, the app goes to the login page with "Your session has expired. Please log in again." and the token is cleared; a normal logout shows no such message (T1-40). Client 36/36.
- Checked the user's report of "no tables in Neon": the tables (`app_settings`, `users`) are on the `dev` and `test` branches, which the app uses; the Neon console opens on the default `production` branch, which has never been used. No data problem.
- Deleted the merged branch `fix/multi-event-settings` (local and GitHub).

## 2026-12-08 — Module 2 (Events & Venue Scheduling): database and API

Branch `feature/module-2-events`.
- **Database** (`020_events.sql`, seed `020_venues.sql`): `venues` (unique name ignoring case, archived flag), `events` (own time window, team sizes 2–10 check, fee/prize/entries checks), `event_rounds` with the exclusion constraint `event_rounds_no_overlap` (active rounds only, back-to-back allowed) and a trigger keeping rounds inside the event window, `round_criteria`. Six starter venues seeded. No convention dates (multi-event decision).
- **Models:** `TimeSlot` (overlaps / contains / describe in Pakistan time), `Venue`, `Event` (seats needed, status steps, registration open), `EventRound` + `Criterion` (weights = 100).
- **API:** venues CRUD (Admin; delete refused with upcoming bookings, past-only venues archived, capacity cut refused below an upcoming event's need); `GET /api/venues/schedule?date=` timeline; events: public browse with category/search, detail (drafts only for owner/Admin), create (DRAFT + "Main" round), edit (re-checks every round; Main moves with the event; fee/type fixed after publishing), status flow (cancel frees venue slots), my events, add/move/delete rounds, replace criteria.
- **Refactoring for the report (SDS 3.6):** commit `ce497a4` has the clash and capacity checks written twice inside `EventController`; commit `18543fc` extracts them into `VenueScheduler` (Map<venueId, Booking[]>, loop with `TimeSlot.overlaps`). Same API tests pass before and after.
- **Deferred:** FR-EV-06's "notify every registered participant" needs registrations (Module 3) and notifications (Module 5); the hook point is in `EventService.updateEvent`. Seats left shows the maximum until Module 3 counts registrations.
- Also removed the last NASCON wording (README, package descriptions); added `TZ` to config for time messages.
- Tests: **server 210/210** (new: 45 API, 10 DB, 18 unit), lint clean. T2-01..T2-27 in TEST_TABLE.
- Next: UI screens (S3 browse, S4 event details, S9 create event + venue schedule, Admin venues) — designing them on the design canvas first.

## 2026-12-08 — Module 2: screens built in React (module complete)

Built the seven screens approved in the design canvas "Eventide Module 2 pages".
- **Shared pieces:**
  - `api/eventsApi.js` (events and venues calls).
  - `lib/eventFormat.js` (labels, local dates and times, PKR, places left, seats needed).
  - `hooks/useApi.js` (load, reload, ignore stale answers).
  - `components/eventUi.jsx` (category tag, status badge, places meter, back link).
  - `components/PublicLayout.jsx` (frame for visitors).
  - CSS added to `styles/app.css`.
- **Pages:**
  - **Browse events** (`/events`) and **event details** (`/events/:id`): open to everyone. Visitors see the public frame; logged-in users see their app frame.
  - **My events** (`/organizer/events`): status tabs. The Admin sees every organizer's events.
  - **Create event** (`/organizer/events/new`), built on `components/EventForm.jsx`:
    - Live venue check: that day's bookings on a lane, a clash message, and seats needed against capacity.
    - Save stays disabled while the check shows a problem; the server checks again on save.
  - **Manage event** (`/organizer/events/:id`):
    - Status steps, Publish / next step, and Cancel event (asks first).
    - Edit details, using the same form.
    - Rounds: change, remove, add.
    - Criteria editor with a live weights total; it saves only at 100.
  - **Venue schedule** (`/organizer/venues`): day timeline per venue. Own events are solid, others grey, drafts dashed; previous and next day buttons.
  - **Admin venues** (`/admin/venues`): add, change, delete. The 409 message is shown when a venue has upcoming bookings; a venue used only in the past is reported as archived.
- **Server:** event summaries now carry `venue {name, others}` (the first round's venue), so browse cards can show where an event is. The API test checks it.
- **Tests:**
  - New client file `pages/events.test.jsx`: 17 tests, T2-28..T2-40.
  - The old "menu page not built yet" test now uses `/payments`, because `/events` is a real page.
  - Totals: **client 53/53**, **server 210/210**, lint clean, build OK.
- **Checks:**
  - Dev DB reset with the Module 2 schema.
  - Smoke-tested the real API on dev: organizer creates an event, a clashing event is refused (409 with the venue message), criteria saved, schedule shows the booking, publish, browse lists it. The dev DB was reset again afterwards to clear the smoke data.
- **Still deferred:** registering (Module 3); the "LIVE" places update (Module 5).

## 2026-12-08 — Module 2 merged; Module 3 branch

- Merged `feature/module-2-events` into `main` with `--no-ff` (merge commit `6ed885f`). On main: client 53/53, server 210/210, lint clean, build OK.
- Created branch `feature/module-3-registration`.

## 2026-12-09 — Module 3 (Participant Registration): database and API

Branch `feature/module-3-registration`.
- **Database** (`030_registrations.sql`):
  - `teams`: a team name is unique per event among active teams, ignoring case.
  - `registrations`: exactly one of user / team; seat count; seat-hold end required while pending.
  - `registration_members`: every person in an entry, individual or team. A partial unique index means a person can hold only one active registration per event (BR-06) at database level. This replaces the SDS's separate `team_members` table, which could not enforce the rule across individual and team entries.
  - Trigger `trg_registration_active_sync`: when a registration is cancelled or expires, its members and team name are freed.
  - View `v_event_seats`, index `idx_reg_hold`, and function `fn_expire_holds()`.
- **Models** (`models/registrations/`):
  - `Registration` (abstract) runs the shared rules in SRS order through `validate()`, a Template Method.
  - `IndividualRegistration` and `TeamRegistration` add the team size and team name rules.
  - `Team` holds a Map of members; `RegistrationFactory` builds the right subclass.
- **API:**
  - `POST /api/events/:id/registrations` (participant). The event row is locked (`FOR UPDATE`) so two people cannot take the last seat at once. Free events are confirmed at once. The response carries an overlap warning when needed (FR-REG-09).
  - `GET /api/registrations/mine` and `DELETE /api/registrations/:id` (leader only, before the event starts).
  - `GET /api/events/:id/registrations?status=` and `/registrations/export` (CSV, formula cells neutralised) for the event's organizer and the Admin.
  - `HoldExpiryJob` runs every 5 minutes from `server.js`.
- **Event changes:** seats left now count real registrations. Cancelling an event cancels its registrations. maxEntries cannot drop below the entries already registered.
- **Deferred:**
  - Marking the payment REFUND_PENDING when a confirmed registration is cancelled, and taking the leader to the payment page: Module 4 (payments). The API already returns `refundDue`.
  - Live seats-left push: Module 5.
- **Tests:**
  - **Server 245/245**. New: 22 API, 4 DB, 9 unit; T3-01..T3-25 in TEST_TABLE.
  - The registration API tests issue participant tokens directly. Logging in that many accounts tripped the login rate limiter (429) in a full run.
- Dev DB reset with the new schema.
- Next: design the Module 3 screens on the design canvas (register on event details, My registrations, organizer Registrations).

## 2026-12-09 — Module 3: screen designs (design canvas)

design canvas "Eventide Module 3 pages", same look as Modules 1–2:
- **Register a team:** the event details page with the registration form, which has:
  - a team name and member e-mails, plus the leader;
  - a live team-size check;
  - server errors shown under each field (unknown e-mail, member already registered, team name taken);
  - a success state: place held with the hold end time, any overlap warning, and "Go to payment".
- **Participant, My registrations:** cards with status, members, and the hold end with time left. Pay now (Module 4). Cancel asks first, and only the leader sees it.
- **Organizer, Registrations:** event picker, status chips, counts, a registrations table, and Export CSV.
Waiting for approval before building the screens.

## 2026-12-09 — Module 3: screens built in React (module complete)

Built the three screens approved in the "Eventide Module 3 pages" canvas.
- **Event details, register box** (`components/RegisterPanel.jsx`). Participants see it instead of the "Take part" box:
  - One click for an individual event.
  - Team name and member e-mails for a team event, with a live team-size check.
  - Server errors appear under the member row or team name they concern.
  - Success shows the hold end and time left, plus any overlap warning.
  - If you are already registered, the box shows your registration instead of the form.
- **My registrations** (`/participant/registrations`):
  - Active / Past and cancelled / All tabs.
  - Pending cards show the hold end and time left.
  - The leader cancels after a confirmation; a member is told only the leader can.
  - "Pay now" stays disabled until payments (Module 4).
- **Registrations** (`/organizer/registrations`, organizer and Admin):
  - Picker for non-draft events, with counts and status chips.
  - A table of teams or participants with universities.
  - Export CSV, through a new `apiDownload` in the API client that downloads with the token.
  - Manage event links to it.
- **Fix:** `App.jsx` had been reformatted to double quotes by a Prettier run in Module 2; it is back to the project's single-quote style.
- **Tests:**
  - New client file `pages/registrations.test.jsx`, 7 tests, T3-26..T3-32.
  - **Client 60/60**, server 245/245, lint clean, build OK.
- **Smoke test on the dev API:** team registration, seats left, member's list, organizer list, CSV, member cancel refused (403), leader cancel. It ran against the dev server you had running.
  - I did not reset the dev DB, to keep your data.
  - The smoke event ("Smoke Hack") was cancelled and the smoke accounts (`smoke.*`) deactivated.

## 2026-12-09 — Module 3 merged; Module 4 branch

- Merged `feature/module-3-registration` into `main` with `--no-ff` (merge commit `b4f9006`). On main: client 60/60, server 245/245, lint clean, build OK.
- Created branch `feature/module-4-payments`.

## 2026-12-09 — Module 4: Payments and Finance, backend

Branch `feature/module-4-payments`. Built from SRS 3.4 (FR-PAY-01..07), UC-06, UC-07 and SDS 3.2 / 4.3.
- **Database** `database/schema/040_payments.sql`:
  - Enums `payment_type`, `payment_method`, `payment_status`.
  - Table `payments`. The amount is set by the server. A rejection must have a reason.
  - Unique index on the transaction reference, ignoring case and spaces (FR-PAY-05).
  - At most one verified payment and one pending payment per registration (FR-PAY-07).
  - Table `payment_receipts` keeps the receipt in the database (JPG/PNG/PDF, 2 MB max), so it moves with Neon branches without needing file storage.
  - The registration trigger now marks a verified payment REFUND_PENDING when its registration is cancelled (FR-REG-07).
  - `fn_expire_holds()` no longer expires a registration whose payment is waiting for review. After a rejection the hold runs on as normal.
- **Models** `models/payments/`:
  - Abstract `Payment`: verify and reject only while pending; rules for who may review or see a payment.
  - `RegistrationPayment`: `calculateAmount` returns the event fee (per person or per team). `onVerified` confirms the registration, or marks a refund if the registration was cancelled meanwhile.
  - `Receipt`: the file type is read from the file's first bytes; file names are made safe.
  - `PaymentFactory`.
  - Sponsorship and accommodation payments will slot into the same hierarchy in their modules.
- **API**:
  - `POST /api/payments`: multipart form with an optional `receipt` file. An `amount` field is refused.
  - `GET /api/payments/mine`.
  - `GET /api/payments`: organizer sees own events, Admin sees all. Filters: status, type, eventId, from, to, page.
  - `GET /api/payments/:id` and `GET /api/payments/:id/receipt` (download).
  - `PATCH /api/payments/:id/verify` and `PATCH /api/payments/:id/reject` (with reason).
  - `GET /api/registrations/:id/payment`: the amount to pay and the payments made so far.
  - Only the team leader pays for a team.
  - Verify and reject lock the registration first, then the payment, in the same order as cancel, so the two cannot deadlock.
- **New dependency:** `multer` 2.5 (uploads in memory, size limit enforced while the upload arrives). `npm audit --omit=dev` reports 0 vulnerabilities.
- **Not done yet:** live notifications to the organizer and payer (UC-06 step 3, UC-07 step 4) come with live updates in Module 5.
- **Tests:** `api/payments` (14), `db/payments` (5), `unit/payments` (7), rows T4-01..T4-17. **Server 271/271**, lint clean.
- **Next:** design the payment screens on the design canvas for approval.

## 2026-12-09 — Module 4: screen designs for approval

design canvas "Eventide Module 4 pages", in the same look as Modules 1–3. The boards are clickable.
- **Pay for a registration** (participant):
  - Summary: event, entry, amount worked out by the server, hold time.
  - Form: method (Bank transfer / JazzCash / EasyPaisa), transaction reference, optional receipt (JPG/PNG/PDF, 2 MB).
  - States shown: reused-reference error, "sent for checking", and a rejected payment with the organizer's reason.
- **Verify payments** (organizer; the Admin gets the same page for every event plus a Type filter):
  - Status chips, event and date filters.
  - Table: payer, item, amount, method and reference, receipt download, status.
  - Verify, or Reject with a reason entered inline; a notice after each decision.
- **Payment history** (participant): a "Pay now" banner for a pending registration; status chips; a table with the rejection reason or refund note.
- **Open question:** the "Where to send it" box is a placeholder. The events have no payment-account field yet.

Waiting for approval before building the React screens.

## 2026-12-09 — Tests moved beside the files they test

You asked for each test file to sit beside the file it tests.
- **Server:**
  - Route tests: `src/routes/<x>Routes.test.js`.
  - Model, service, middleware and error tests: beside their own files, split by class, e.g. `models/payments/Receipt.test.js`, `services/HoldExpiryJob.test.js`.
  - Database tests: beside their SQL files, e.g. `database/schema/040_payments.test.js`.
  - Shared helpers stay in `server/tests/helpers.js` and `globalSetup.js`. Jest now looks in `server/src` and `database/`.
- **Client:** the three multi-page files are split into one file per page or component, e.g. `pages/MyRegistrationsPage.test.jsx`, `components/RegisterPanel.test.jsx`.
- **How it was done:** a script split each file by describe block and gave each new file only the imports and helpers it uses. The test code itself is unchanged.
- **Docs:** `docs/TEST_TABLE.md` now has a table mapping the old file names in earlier rows to the new files.
- **Check:** I ran everything once from the new places to make sure nothing broke. Server 271/271, client 60/60 (same counts as before), lint clean.

## 2026-12-09 — Module 4: payment details, required screenshot, storage and screens

Your decisions from the chat, built:
- **Where to send the money:** each event now has **Payment details** (up to 500 characters, e.g. JazzCash number, bank account).
  - A paid event cannot be published without them (422, field `paymentDetails`); once published they cannot be cleared. Free events don't need them.
  - The Pay screen shows them with the organizer's name (the quote endpoint now returns `payTo`).
- **Screenshot required:** a payment must include a screenshot of the transaction (JPG, PNG or PDF, up to 2 MB; type checked from the file's bytes). Without one: 400 `receipt: attach a screenshot of the transaction`.
  - This changes the SRS, where the receipt was optional (FR-PAY-02). Noted here as an agreed deviation.
- **Where screenshots live:** Neon Object Storage (S3-compatible), private bucket `payment-receipts` on the dev branch.
  - Code talks to a `FileStore` interface with two classes: `S3FileStore` (AWS SDK; works with Neon now and AWS later by changing only `.env`) and `LocalFileStore` (a folder; used by tests and by anyone without a bucket).
  - The database keeps only a random key per file (`payment_receipts.storage_key`), not the bytes.
  - If saving the payment fails after the upload, the file is removed again.
  - **Cap:** all screenshots together may use at most `RECEIPT_MAX_TOTAL_MB` (100 MB by default). Past that, new payments get 422 "Screenshot storage is full."
  - Keys stay in `server/.env` (git-ignored). `server/.env.example` lists the variable names only, with the `neon` commands to get them.
  - Checked on dev: wrote, read back and deleted a test object (only true/false printed, no keys).
- **Screens** (from the design canvas "Eventide Module 4 pages"):
  - **Pay** (`/payments/registrations/:id`): summary, amount from the server, hold time, where to send it, method buttons, reference, required screenshot; sent, verified and rejected states.
  - **Verify payments** (`/organizer/payments`, and `/admin/payments` with a Type filter): status chips (pending first), event and date filters, inline screenshot viewer with a checklist, Verify, Reject with a reason.
  - **Payment history** (`/payments`): Pay now banner for the leader of a registration still waiting, status chips, reasons and refund notes.
  - **Event form:** a Payment details box appears when the fee is above 0.
  - **Pay now** buttons on My registrations and the event page are now live (leader only).
- **Tests** (beside their files): `PaymentService.test.js` (fakes), `storage/LocalFileStore.test.js`, `storage/S3FileStore.test.js` (fake S3 client), new cases in `paymentRoutes`, `eventRoutes`, `040_payments`, `Receipt`, and client `PayPage`, `VerifyPaymentsPage`, `MyPaymentsPage`. A shared client harness `client/src/test/appHarness.jsx` replaces copy-pasted setup in new page tests. Rows T4-18..T4-26 in `docs/TEST_TABLE.md`.
- **Databases:** test and dev re-created with the new schema (dev data was sample data only).
- **Results:** server 284/284, client 71/71 (23 files), lint clean on both.

## 2026-12-09 — Module 4 merged into main

`feature/module-4-payments` merged with `--no-ff`. Tests re-run on main: server 284/284, client 71/71. Main pushed. Next: `feature/module-5-judging`.

## 2026-12-09 — Module 5: Judge and Evaluation (branch `feature/module-5-judging`)

- **Designs:** design canvas "Eventide Module 5 pages": judge score sheet (S7), organizer judges and publishing, live leaderboard (S8), participant results. Built from it without waiting for approval, as you asked.
- **Plan order:** `docs/IMPLEMENTATION_PLAN.md` had Live Updates as Module 5. Modules 5–7 now follow the SRS numbering (5 Judging, 6 Chat, 7 Live updates), so live updates come last and are wired into everything at once.
- **Database** (`050_judging.sql`):
  - Tables: `judge_assignments` (one per judge and round; only Judge accounts), `score_sheets` (one per judge and entry, holds the feedback), `scores` (one mark per criterion), `event_winners`.
  - Triggers: `trg_score_within_max` (marks ≤ the criterion maximum, criterion in the same round, round not published), `trg_sheet_rules` (only confirmed entries of the event), `trg_results_stay_published`.
  - Views: `v_judge_totals` (each complete sheet's weighted total) and `v_round_leaderboard` (average and `RANK()`).
  - Deviation: the SDS puts feedback on every `scores` row; it is stored once per sheet instead. Publishing runs in one service transaction instead of `sp_publish_round_results`.
- **Backend:**
  - Models `ScoreSheet` (checks each mark, names the criterion in errors, total = Σ marks/max × weight ÷ 10) and `Leaderboard` (Map per entry → average → sort → ranks 1, 1, 3; winners = places 1–3).
  - `ScoringService`, `JudgingRepository`, `JudgingController`, `judgingRoutes`.
  - Endpoints: `GET /api/judges`, `GET /api/events/:id/judging`, `POST|DELETE /api/rounds/:id/judges`, `GET /api/judging/rounds`, `GET /api/rounds/:id/sheet`, `PUT /api/rounds/:id/scores/:registrationId`, `GET /api/rounds/:id/leaderboard`, `GET /api/leaderboards`, `POST /api/rounds/:id/publish`, `GET /api/events/:id/winners`, `GET /api/registrations/:id/results`.
  - Rules chosen where the SRS is silent: scoring opens when the organizer marks the event **ongoing**; publishing needs the event ongoing or completed and at least one scored entry; a judge who has scored can't be removed; criteria can't change once anyone has scored (409); before publishing, a leaderboard is visible only to the organizer, the round's judges and admins; feedback is shown to participants as "Judge 1", "Judge 2" (no names).
  - Publishing the last round records the top three places (ties share a place) in `event_winners`; notifications for this come in Module 7.
- **Screens:**
  - **Judges and results** (`/organizer/judges`): per round, the judges with how many entries each has scored; assign or remove; publish with a confirmation that warns about unscored entries and says whether it is the final round.
  - **Score teams** (`/judge/scoring`): pick a round, entries list with Scored / Not scored, score sheet with a live total, per-mark errors, feedback, read-only once published.
  - **Leaderboards** (`/leaderboards`): event and round picker, draft banner for staff, podium for a published final round, ranks with ties. Refreshes every 15 s until Module 7 makes it live.
  - **Your results** (`/participant/registrations/:id/results`): rank, average score, average marks per criterion, judges' feedback, winner banner. "Results" button on My registrations once the event is ongoing.
  - **Event page:** a Winners panel after the final round is published.
- **Tests** (beside their files): `ScoreSheet.test.js`, `Leaderboard.test.js`, `ScoringService.test.js` (fakes), `judgingRoutes.test.js`, `050_judging.test.js`; client `JudgesPage`, `ScoreTeamsPage`, `LeaderboardsPage`, `ResultsPage`, `judgingFormat` tests. Rows T5-01..T5-15 in `docs/TEST_TABLE.md`.
- **Databases:** test and dev re-created with the new schema.
- **Results:** server 314/314 passed (lint clean), client 82/82 passed (lint clean).

## 2026-12-09 — Module 5 merged into `main`

- `feature/module-5-judging` merged with `--no-ff` and pushed. On `main` (same tree as the tested branch): client 82/82; Module 5 server tests 68/68 on a rerun. The first run on `main` had one judging route test time out while Neon was slow (the whole file took 222 s); the rerun passed 6/6 with no change.

## 2026-12-09 — Module 6: Event Chat (branch `feature/module-6-chat`)

- **Designs:** design canvas "Eventide Module 6 pages": S6 event chat (chat list with unread counts, messages with role badges and teams, members, too-fast / read-only / not-a-member states) and organizer removal. Built from it without waiting for approval.
- **Database** (`060_chat.sql`):
  - `chat_messages`: 1–1000 characters after trimming; soft delete via `deleted_at` + `deleted_by`; `idx_chat_event`.
  - `chat_reads`: each member's last-read message, used for unread counts.
  - Triggers: no new messages in draft, completed or cancelled events; a message's text can never be edited and a removal can't be undone. Moderators can still remove messages after the event.
- **Backend:**
  - `ChatMessage` model: `cleanBody`, role badges, `canBeDeletedBy`; a deleted message's JSON carries no text or sender.
  - `ChatService`: membership through each role's `canJoinChat()` (Module 1), with the facts from `ChatRepository.memberContext`. Also paging (50), 5 messages per 10 s per person and event (the existing `SlidingWindowLimiter`), read-only after the event, deletion rules.
  - `ChatRepository`, `ChatController`, `chatRoutes`.
  - Endpoints: `GET /api/chats`, `GET /api/events/:id/chat?before=`, `GET /api/events/:id/chat/members`, `POST /api/events/:id/chat`, `DELETE /api/chat/:messageId`.
  - Rules chosen where the SRS is silent: a draft event has no chat (422); after the event, senders can no longer delete but the organizer and admins can; deleting twice is harmless.
- **Screen:** `/chat` and `/chat/:eventId` for participants, organizers, judges and admins ("Event chat" / "All chats" in the menus):
  - chat list with unread badges;
  - messages with ORGANIZER / JUDGE / ADMIN badges and team names;
  - "Load older messages";
  - send box with a character count;
  - a 429 disables Send for the seconds the server gives;
  - read-only note;
  - Delete with an inline confirmation;
  - members panel.
- **Polling until Module 7:** messages refresh every 3 s and the chat list every 15 s. Module 7 replaces this with live updates.
- **Tests** (beside their files): `ChatMessage.test.js`, `ChatService.test.js` (fakes), `chatRoutes.test.js`, `060_chat.test.js`, `ChatPage.test.jsx`, `chatFormat.test.js`. Rows T6-01..T6-13 in `docs/TEST_TABLE.md`.
- **Fixes while building:**
  - The message box's label also took in the "0 / 1000" counter, so its accessible name was wrong. The counter now sits outside the label.
  - The Send cool-down called `Date.now()` during render, which lint flags as impure. It is now a timer in an effect.
- **Databases:** test and dev re-created with the new schema.
- **Results:** server 350/350 passed (lint clean), client 92/92 passed (lint clean).

## 2026-12-09 — Module 6 merged into `main`

- `feature/module-6-chat` merged with `--no-ff` and pushed. On `main` (same tree as the tested branch): client 92/92, chat server tests 36/36.

## 2026-12-09 — Module 7: Live Updates and Notifications (branch `feature/module-7-live`)

- **Designs:** design canvas "Eventide Module 7 pages": the bell with its panel, LIVE markers on seats, and the "live updates paused" hint. Built from it without waiting for approval.
- **Database** (`070_notifications.sql`): `notifications` (kind enum, title, body, in-app link only, `read_at`). Indexes for the bell list and the unread count.
- **Backend:**
  - **`LiveUpdateHub`:** `Map<channel, Set<Response>>`, server-sent events, a 25 s heartbeat, unsubscribes on close; closed on shutdown.
  - **Channels:** `event:{id}`, `leaderboard:{roundId}`, `chat:{eventId}`, `user:{id}`. Frames say only *what* changed. Pages re-fetch through the normal API, so a stream never carries data the viewer couldn't already read.
  - **`LiveService`:** issues 60-second stream tokens (`POST /api/live/token`), because `EventSource` cannot send an Authorization header. Checks each channel on `GET /api/live?token=&channels=`:
    - `user:*` is own only;
    - `chat:*` needs chat membership;
    - more than 20 channels or unknown names are 400.
  - **Token purpose:** tokens now carry a purpose. A stream token is not accepted as a login and vice versa.
  - **`NotificationService`** + `NotificationRepository`. `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`. A notification that fails to save is logged and never fails the action that caused it.
  - **Publishers wired in:**
    - registrations: seats on register, cancel and expiry; "Registration confirmed" for free events; "Registration expired" from the 5-minute job;
    - payments: organizer gets "New payment to verify"; payer and team get "Payment verified", "Payment rejected" with the reason, or "refund due";
    - events: status pushed; "Schedule changed" when a published event's times or a round's time or venue change (FR-EV-06, which was waiting for this module); "Event cancelled" to confirmed participants;
    - judging: leaderboard pushed on every saved score; "Results published" to participants;
    - chat: new and removed messages pushed.
  - **Seat-hold expiry:** `RegistrationRepository.expireHolds` now returns which registrations expired (same rule as `fn_expire_holds()`), so their members can be told.
  - **Deviation:** holds expired at the moment someone else submits a payment are not notified; the payer sees "Registration expired" on screen.
  - **Later modules:** "Room allocated" and "Sponsorship activated" are in the notification kinds; Modules 8 and 9 send them.
- **Client:**
  - **`liveClient`:** fresh token per attempt; after 3 failures in a row it reports *paused* and retries every 15 s.
  - **Hooks:** `useLive`, `useLiveRefresh` (re-fetch on a message, poll every 15 s while not live) and `useLivePaused`.
  - **Bell** in the top bar: unread count, panel, mark one or all read, follows the link. **"Live updates paused" hint** at the top of every page. **LIVE marker** beside seats and on chat and leaderboards.
  - **Live pages:** Event page, Browse events, My registrations, Leaderboards and Chat. They replace the 15 s leaderboard timer and the 3 s chat polling.
  - **Visitors** who are not logged in can't get a stream token, so public pages poll every 15 s for them.
- **Tests** (beside their files): `LiveUpdateHub.test.js`, `LiveService.test.js`, `NotificationService.test.js`, `liveRoutes.test.js` (a real HTTP server reading the stream), `070_notifications.test.js`; client `liveClient.test.js`, `NotificationBell.test.jsx`. Rows T7-01..T7-14 in `docs/TEST_TABLE.md`.
- **Plan order:** this finishes the requested Modules 4–7.
- **Databases:** test and dev re-created with the new schema.
- **Bug found by the full run and fixed:** my first `expireHolds` query copied the Module 3 rule and forgot Module 4's "a payment under review keeps the place". The rule now lives once in SQL: `fn_expire_holds_list()` (070), with `fn_expire_holds()` counting from it.
- **Other fixes:** a registration test was updated for the new `expireHolds` result (it now also lists the expired registrations). The two stream tests that open many requests got the same 120 s timeout as the others.
- **Results:** client 102/102 (lint clean); server lint clean.
  - The full server run (372 tests) hit Neon connection drops (`ECONNRESET`, "Connection terminated due to connection timeout") partway through.
  - Every file that failed was rerun on a freshly reset test database, and all passed: registration + payment 45/45, live 8/8, judging, event and chat green.
  - The other files passed in the full run.

## 2026-12-09 — Module 7 merged into `main`

- `feature/module-7-live` merged with `--no-ff` and pushed. `main` is the same tree as the tested branch (client 102/102 re-confirmed on the branch just before merging). Modules 4–7 are done.

## 2026-12-10 — Full server suite on `main` (after Module 7)

- Run by the user: `npx jest --runInBand` → 371/372 passed in 1120 s (45 files). The one failure, the receipts test in `040_payments.test.js`, was a Neon "Connection terminated due to connection timeout". That file rerun alone: 5/5. `main` is green through Module 7.

## 2026-12-10 — Module 8: Sponsorship (branch `feature/module-8-sponsorship`)

- **Decision (user, 2026-12-10):** a sponsorship is **per event**. The sponsor picks an event and then a package; slots count per event; that event's organizer verifies the payment and delivers the benefits. The Admin edits the packages platform-wide.
- **Designs:** design canvas "Eventide Module 8 pages": packages and contract, my sponsorships, organizer deliverables, admin package editor.
- **Database:**
  - `080_sponsorship.sql`: tables `sponsorship_packages`, `sponsorships` and `sponsorship_deliverables`.
  - `fn_sponsorship_rules` enforces the slot limit under an advisory lock (sold out raises 409) and accepts only published or ongoing events.
  - Deliverables exist only on active sponsorships.
  - `payments.sponsorship_id` added; exactly one item column per payment type.
  - A cancelled sponsorship's verified payment becomes REFUND_PENDING; cancelling an event cancels its sponsorships.
  - New notification kind `deliverable_delivered`.
  - Seed `080_sponsorship_packages.sql` adds the five packages.
- **Backend:**
  - Models `SponsorshipPackage` and `Sponsorship`, plus a new `Payment` subclass `SponsorshipPayment`.
  - `SponsorshipRepository`, `SponsorshipService`, `SponsorshipController`, `sponsorshipRoutes`:
    - `GET/PATCH /api/sponsorship-packages`
    - `POST /api/sponsorships`, `GET /api/sponsorships/mine`, `GET /api/sponsorships`
    - `POST /api/sponsorships/:id/cancel`, `GET /api/sponsorships/:id/payment`
    - `PATCH /api/deliverables/:id`
  - A sponsorship keeps the price and benefits it was accepted at, so later Admin edits don't change a signed contract.
  - The free Media Partner package is active at once.
  - A sponsor may withdraw before paying.
  - `PaymentService` is generalised: a payment pays for a registration or a sponsorship. Each kind says how it is found, locked and checked. `Payment` gains `lockItem()` and `announceReview()`, so verify and reject never check the subclass.
  - `POST /api/payments` takes `registrationId` **or** `sponsorshipId`, exactly one.
- **Client:**
  - Pages: Sponsor an event (`/sponsor/packages`, slots update live), My sponsorships (`/sponsor/deliverables`, progress bar, live), Pay for a sponsorship (`/payments/sponsorships/:id`, the same payment form), Sponsors (`/organizer/sponsors`), Sponsorship packages (`/admin/packages`).
  - Payments lists the sponsor's unpaid sponsorships. Verify payments wording covers sponsorships.
- **Bugs found and fixed:**
  - My API test expected 403 when another organizer verifies; the system gives 404 (the payment isn't even visible to them, as in Module 4). The test was corrected.
  - The organizer's "saved" note read the dropdown's value after the server replied, when React had already reset it, so it named the old status. The value is now read before the request.
- **Tests** (beside their files): server `SponsorshipPackage.test.js`, `Sponsorship.test.js`, `SponsorshipPayment.test.js`, `SponsorshipService.test.js`, `sponsorshipRoutes.test.js`, `080_sponsorship.test.js`; client `sponsorFormat.test.js` plus a test per new page. Rows T8-01..T8-15 in `docs/TEST_TABLE.md`.
- **Commits:** from this module on, commits carry no AI co-author lines (user's instruction).
- **Results:**
  - Server lint clean. Full run 424/425; the one failure (`040_payments.test.js`) was a Neon "Connection terminated due to connection timeout" while creating its test user. That file rerun alone: 5/5.
  - Client 118/118, lint clean.

## 2026-12-10 — Module 8 merged into `main`, together with Fahad's UI redesign

- `feature/module-8-sponsorship` merged with `--no-ff`. Retest on `main`: sponsorship, service and model tests 161/161; client 118/118.
- Meanwhile Fahad merged PR #2 (`feature/ui-redesign`): the dark glass theme, an icon rail and top bar, a redesigned browse page with cover art, and dashboards for all five roles. Merged `origin/main` into `main`.
  - One conflict, at the end of `app.css`: kept Fahad's styles (they already cover the Module 7 live badge and paused hint) and rewrote the Module 8 styles with his theme tokens.
  - After the merge: client 133/133 (lint clean). Server unchanged by the redesign.
- Pushed `main`.

## 2026-12-10 — Module 9: Accommodation and reports (branch `feature/module-9-accommodation-reports`)

- **Decisions (user, 2026-12-10):**
  - Stay dates (FR-ACC-01, replacing "within the convention dates"): check-in no earlier than the day before the first event the participant is confirmed in; check-out by 12:00 noon the day after the last; the stay is counted in nights. Example: events on 20 and 21 Dec → stay 19 Dec to noon 22 Dec at the latest.
  - The Admin runs the hostel: rooms, nightly prices, payment details, verifying stay payments and placing guests by hand. Organizers see and check in/out the guests confirmed in their own events.
  - Fahad's UI redesign is the visual theme only; behaviour, backend and database stay ours. Module 9 pages use his theme.
- **Design:** design canvas "Eventide Module 9 pages", in the dark glass theme: request a room, hostel, guests, reports.
- **Database (`090_accommodation.sql`, seed `090_hostel.sql`):**
  - `hostel_settings` (payment details, 12:00 check-out), `room_type_prices`, `rooms` (one gender each; Single 1, Double 2, Dormitory 3-12).
  - `accommodation_requests`: nights and amount are generated columns (price per night copied at request time); one active request per participant; `fn_stay_window` and a trigger enforce the confirmed-registration and date rules.
  - `room_allocations` with `trg_room_capacity` (room open, right type and gender, a free place every night; the room row is locked so allocations queue) and `sp_check_out_room` (check-out frees the place).
  - `payments.accommodation_request_id`; a payment names exactly one item; a withdrawn paid stay becomes REFUND_PENDING.
  - `v_round_venue_minutes` / `v_venue_utilisation`: booked minutes inside 08:00-20:00 per venue and day ÷ 720.
  - New notification kind `room_waitlisted`.
- **Backend:**
  - Models `Room`, `AccommodationRequest`, `Report`; `AccommodationPayment` (a third `Payment` subclass: only the Admin reviews it; verifying calls the allocator).
  - `AccommodationAllocator`: rooms of the type and gender with a place every night; picks the fullest that fits.
  - `AccommodationService`: request, withdraw, place after payment (else wait-list and tell the Admins), manual allocation, check-in/out (check-out places wait-listed guests who now fit), rooms, prices, payment details. Live hints on the new `hostel:1` channel.
  - `ReportService` + `ReportRepository`: participation (per event, category, university, gender), venue use, revenue (verified by type, pending, refund pending), hostel occupancy (Admin only), results. Date filters, organizer scope, CSV with formula-like cells made harmless.
  - Routes: `/api/accommodation…`, `/api/rooms`, `/api/hostel`, `/api/reports/:type?from&to&format=csv`. `POST /api/payments` also takes `accommodationRequestId`.
  - New permission `HOSTEL_MANAGE` (Admin). Menus: Admin "Hostel"; the organizer's "Accommodation" item is now "Guests".
- **Client:** Accommodation (`/participant/accommodation`), Pay for your stay (`/payments/accommodation/:id`), Hostel (`/admin/hostel`), Guests (`/organizer/accommodation`), Reports (`/reports`: totals, single-colour bar charts with value labels plus the table, date filters, CSV). Payments shows an unpaid stay; Verify payments explains a stay's outcome.
- **Bugs found and fixed:**
  - Sponsorship and stay "Pending payment" badges used a class that does not exist (`badge-reg-pending`), so they had no colour; now `badge-reg-pending_payment`.
  - My first PaymentService change built the "new payment" notification before knowing anyone would get it, which broke an existing unit test with a minimal user; it is built only when sent again.
  - API tests read field errors from the wrong place (`error.field` instead of `error.details.field`); corrected.
- **Tests** (beside their files): server `Room`, `AccommodationRequest`, `AccommodationAllocator`, `AccommodationPayment`, `Report`, `AccommodationService`, `ReportService`, `accommodationRoutes`, `reportRoutes`, `090_accommodation`; client `stayFormat` and one per new page. The layout test that used the accommodation page as an "unbuilt page" now uses an unknown path. Rows T9-01..T9-16 in `docs/TEST_TABLE.md`.
- **Results:** server lint clean, full run on a freshly reset test database 491/491; client lint clean, 155/155.

## 2026-12-10 — Module 9 merged into main

- `feature/module-9-accommodation-reports` merged `--no-ff` into `main` (merge e445477).
- Retest on main: client lint clean, 155/155; server lint clean, full run 469/491 with 22 failures in 5 files, all network drops (`getaddrinfo ENOTFOUND` on the Neon host and 30 s timeouts, run times of hours from the machine sleeping). Those 5 files rerun: 36/36 passed.
- Dev database reset with the Module 9 schema and hostel seed.

## 2026-12-10 — Dev database holds demo data: no more dev resets

- Fahad added demo data on the dev branch (organizer, judge, sponsor, 6 participants, 5 events, registrations, payments, a team), all created after the last dev reset (10:55 UTC), so it is intact.
- Rule from now on: only the test branch is ever reset (`npm run db:reset:test`); tests never touch dev. Future schema additions go into dev as additive changes, after asking, never by rebuilding it.
- Earlier dev resets: Modules 1, 2 and 9 are logged; Module 3 was skipped on purpose; Modules 4 to 8 were not logged.

## 2026-12-10 — Module 10: Dashboards (branch `feature/module-10-dashboards`)

- **Before starting:** main had two new pull requests from Fahad (UI polish, docs wording). My unpushed log commit was rebased on top of them; nothing conflicted.
- **Design:** a design canvas "Eventide Module 10 dashboards" with the five role dashboards in Fahad's dark glass theme, following wireframe S2 (stat tiles, upcoming rounds table, notifications).
- **Database:** no change. The dashboards read existing tables and views (`v_event_seats`, `v_judge_totals`, `v_round_leaderboard`), so the dev database and its demo data were not touched.
- **Backend:**
  - Each role's `getDashboard()` now also lists its widgets (SDS 3.2 polymorphism): participant `participantSummary`, `upcomingRounds`, `myResults`, `notifications`; organizer `organizerSummary`, `organizerEvents`, `notifications`; judge `judgeRounds`, `notifications`; sponsor `sponsorships`, `notifications`; admin `adminSummary`, `liveEvents`, `notifications`.
  - `DashboardRepository`: read-only queries, each for the requesting user only (Admin: all of Eventide).
  - `DashboardService` builds exactly the widgets the role lists, from the logged-in user's own id; an unknown widget is a programming error.
  - `GET /api/dashboard` (any logged-in role).
- **Client:**
  - The home page of every role now shows server figures: stat tiles, a table or event rows, a bar chart (single colour, values written on the bars), a "needs your attention" list for organizers and the Admin, notifications, and Fahad's open-events cards and chats panel. It reloads live on the user's own channel (and the hostel channel for the Admin).
  - The bar chart is now one shared component (`BarList`), used by the dashboards and the reports.
- **Checked on dev data (read-only queries):** the queries run on Fahad's demo data and give sensible figures (e.g. Sara Malik: 5 events, 8 confirmed entries, 2 payments to verify).
- **Tests:** server `DashboardService.test.js`, `routes/dashboardRoutes.test.js`; client `BarList.test.jsx`, `HomePage.test.jsx` rewritten for the new API. Rows T10-01..T10-08 in `docs/TEST_TABLE.md`.
- **Results:** server lint clean, full run on a freshly reset test branch 501/501; client lint clean, 161/161, build OK.

## 2026-12-10 — Module 10 merged into main

- `feature/module-10-dashboards` merged `--no-ff` into `main` (merge 3b82629); no new commits on GitHub's main in between.
- Retest on main: client lint clean, 161/161; server lint clean, full run on a freshly reset test branch 501/501.
- Fahad's dashboard (`HomePage.jsx`) is the base: his layout, stat tiles, event rows, open-event cards, quick actions and chats panel are kept; its figures now come from `GET /api/dashboard` instead of being counted in the browser, and some of his content changed: participant "Coming up" tile → "Room" and "Unread chat" (wireframe S2), "Your upcoming events" list → upcoming rounds table; organizer "Open for entries", "Happening now" and "Drafts" tiles folded into "Your events" (plus confirmed entries, payments to verify, income); judge, sponsor and Admin boards got more figures; his three dashboard tests were replaced by six against the new API.
- Dev database not touched (no schema change).

## 2026-12-10 — Fix: Tickets kept asking to pay after paying (branch `fix/ticket-pay-button`, bug B-07)

- **Reported (user):** after registering and paying, the Tickets tab still showed "Pay now" until the organizer verified; the pay page and Payments page were right.
- **Cause:** My registrations decided from the registration status alone (`pending_payment` until verification). The Module 10 dashboard had the same rule.
- **Fix:** `GET /api/registrations/mine` adds `paymentUnderReview` to each registration. The ticket then shows "Payment sent", says the place is kept (FR-REG-06 already stops a hold from expiring while a payment is under review), and links to the payment. The participant dashboard counts such places as "being checked", not "waiting for payment", and the upcoming rounds table says "Payment sent".
- **Docs:** bug B-07 in `docs/BUG_LOG.md`; rows TF-01, TF-02 in `docs/TEST_TABLE.md`. Rows B-05 and B-06 appeared twice in the bug log (same text); the duplicates were removed.
- **Tests run (fix scope only, per the user):** server lint clean; `paymentRoutes`, `registrationRoutes`, `dashboardRoutes` and all service tests 130/130; client lint clean, 162/162. The full server suite was not rerun for this fix.

## 2026-12-10 — Module 11: Delivery (branch `feature/module-11-delivery`)

- **Single database scripts:** `npm run db:build-schema` (`server/scripts/build-schema.js`) joins `database/schema/*.sql` into `database/schema.sql` (1,345 lines) and `database/seed/*.sql` into `database/seed.sql`. The module files stay the source; `build-schema.test.js` fails if the single scripts fall out of date. `db:reset --combined` and `npm run test:combined` build the database from the two single scripts.
- **Final full run:** test database built from `database/schema.sql` only; server 64 suites, 505/505 passed (1089 s); client 162/162. Rows T11-01 to T11-03 in `docs/TEST_TABLE.md`.
- **Docs:** `docs/REFACTORING.md` (five refactorings with before/after commits), `docs/API.md` (every endpoint, roles, error codes), README updated (PostgreSQL 18 on Neon, real setup and test commands, API port 5000, links to the new docs).
- **Still open (at the time):** screenshots, NFR checks, report, tag `v1.0`, deliverable zip. All done on 2026-12-11 below.
- **2026-12-11:** browse, login and sign-up pages no longer describe Eventide as NASCON-only (affected client tests 31/31). Project report (PDF, 22 pages) and 12-slide presentation prepared outside the repository for submission.
- **2026-12-11, non-functional checks** (built site on this PC, test database only; rows T11-04 to T11-06):
  - **Screens:** at 360 px every signed-in page scrolled sideways by 69 px. The top-bar search box would not shrink; it now can, and the bar is tighter on phones. 40/40 page and width pairs pass.
  - **Lighthouse:** added a meta description, `robots.txt` and a favicon (the missing favicon was the console error); the web font no longer blocks the first paint; the browse page keeps the trending banner's space while loading (layout shift 0.32 → 0.002); the logo link has a name; the trending dots have a 24 px tap area; category tiles and "Register now" no longer have hidden names that differ from their visible text. Result: 100 in all four categories on login and browse, mobile and desktop.
  - **Load:** the database pool was fixed at 10 connections. It is now `DB_POOL_MAX` (default 30). At 50 users 97.5% of requests finish under 500 ms; at 200 users the average is 1.45 s with no errors. NFR-01 is met at 50 users, not at 200, from this PC.
  - **Tests run (affected only):** client BrowseEventsPage and components 23/23 (one test now finds the Gaming tile by its visible name), server `eventRoutes` 47/47 and `systemRoutes` 5/5, lint clean.

## 2026-12-11 — Deployment (branch `feature/deployment`)

- **API on Render** (set up by Shaheer): `server/` as a web service in Singapore, next to the Neon database; `/api/health` reports the database connected.
- **`client/vercel.json`:** `/api/*` is forwarded to the Render service; other paths go to `index.html` so reloading a page such as `/events/5` works.
- **`TRUST_PROXY`** (`server/src/config/trustProxy.js`): behind Vercel and Render every request arrived from a proxy address, so the login rate limit would have counted all visitors as one. The setting is now read from the environment (default: this machine only, as before); Render uses `true`.
- **Tests run (affected only):** `trustProxy.test.js` 3/3 (new), `systemRoutes` and `authRoutes` with config 33/33, lint clean.
- **Full run before release:** server 65 suites, 508/508 passed (1064 s); client 162/162 (row T11-07). Two earlier full runs that day are not counted: the first had 2 failures from a dropped database connection in `030_registrations.test.js` (the file passes 4/4 on its own); in the second, a small test run was started while it was going, and its database reset removed rows the full run was using (11 failures). Rule kept since: one server test run at a time.
- **Merged into main and tagged `v1.0`.**

## 2026-12-15 — Assignment 4 documents

- **SRS and SDS version 2.0** (`docs/Eventide_SRS`, `docs/Eventide_SDS`, Word and PDF): corrected to match the finished website, with new diagrams and a closing table of every change since version 1.0 and its reason.
- **Diagrams** redrawn from the code and `database/schema.sql` (`docs/diagrams/v2`, draw.io files and pictures). The sequence diagrams stay as in version 1.0; the SDS notes the classes that were renamed.
- **High-fidelity prototype** (`docs/prototype/index.html`): one file with 47 clickable screens in the final look, for all five roles. It was made from the finished website's own pages, run on the test database with sample data.
- **Fix:** the sign-up page still said "the rest of NASCON"; it now says "tournaments".
- **README:** screenshots of the website and links to the new documents.
- **Corrections:** seven commit numbers in this log pointed at commits that are not on `main`; they now name the matching commits on `main`. The rule for shared ranks is BR-09, not BR-14 (test T5-06 and the comment in `Leaderboard.js`).
- Tests run (affected only): `SignupPage.test.jsx` and lint. The test database was reset for the sample data; the dev database was not touched.

## 2026-12-16 — Fix: totals of zero said "Free" (bug B-08)

- **Problem:** the Revenue report and the organizer's "Income verified" tile showed "Free" when nothing had been collected.
- **Fix:** new `moneyTotal()` in `client/src/lib/eventFormat.js` shows "PKR 0" for totals; event fees still say "Free".
- **Tests run (affected only):** `ReportsPage.test.jsx` (one new test) and `HomePage.test.jsx`, 10/10; lint clean.
