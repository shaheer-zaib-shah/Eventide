# Progress Log

One row is added every week (CEP Git rules). Commit links point to the main commit of that week's work.

| Week | Date | Work done | Who | Problems | Next step | Commit |
|---|---|---|---|---|---|---|
| 1 | 25 Nov 2026 | Repository created with README, .gitignore and folder skeleton. SRS v1.0 (numbered FRs, NFRs, use cases, constraints) and SDS v1.0 (architecture, class design, ERD, UI, error handling) added to `docs/`. Low-fidelity wireframes (9 screens) and PlantUML diagram sources added. Event chat module added to scope as requested at proposal approval. | Shaheer Zaib (SDS: architecture, database, error handling; diagrams), Fahad Ali Khan (SRS; wireframes; UI design) | Deciding between WebSockets and SSE for chat; chose SSE + REST so chat reuses the same auth, validation and error handling. | Week 2: database schema and seed script, Express skeleton with auth and roles, React layout and login pages. | https://github.com/shaheer-zaib-shah/Eventide/commit/707c72eaaf099c98dbf6061e3e3bfded723c701f |

## Detailed work log

Every change made to the project with Claude Code: what was done, why, and what was verified. Newest entries at the bottom. Secrets are never written here.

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
  - Installed the Neon plugin for Claude Code (Neon MCP server + 7 Neon agent skills, user-level).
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
- Checked: CLI signed in; `.neon` links the project to `production`; Claude Code plugin `neon-postgres@neon` enabled; it provides the Neon MCP server (`https://mcp.neon.tech/mcp`, OAuth, no key on disk); `neon skills status --global` → all 7 skills up to date.
- **No changes made**: everything was already installed by `neon init` in step 3, and Neon's guide says not to also run `neon mcp` / `neon skills` when the plugin is installed (it would duplicate them).
- Open item: the MCP server has not been signed in yet (optional; the CLI already covers the same tasks).

### 6. Started the detailed work log
- Started the detailed work log in `PROGRESS_LOG.md` (below the weekly table). From now on every change in the project is recorded here.

**Nothing has been committed to git yet.**

### 7. Committed the setup work
- Created branch `chore/neon-db-setup` (feature work stays off `main`, CEP rule C-07).
- Commit `43908bc` "Connect server to Neon PostgreSQL with a pg pool and health check": `.gitignore`, `neon.ts`, root `package.json`/lock, `PROGRESS_LOG.md`, `server/.env.example`, `server/package.json`/lock, `server/src/`.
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
- Saved the testing rule in Claude's project memory alongside the earlier logging rule.

### 10. Plan finalised: module by module
- Decision (user): build **one module at a time, completely** — its database, backend and UI, then its tests — before starting the next. The proposal's split (Fahad = UI, Shaheer = server) no longer applies; both work on whole modules.
- Rewrote `docs/IMPLEMENTATION_PLAN.md` as Modules 0–11, each with Database / Backend / UI / Tests steps.
- Database now grows per module: one numbered SQL file per module in `database/schema/` (+ seed files), applied by `npm run db:reset`; combined into `database/schema.sql` at delivery (the proposal's single creation script).
- Saved the rule in Claude's project memory.
