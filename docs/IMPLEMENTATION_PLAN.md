# Eventide — Implementation Plan

Build order for Assignment 4, derived from the approved proposal, SRS v1.0 and SDS v1.0. Requirement IDs refer to the SRS.

## How we build

- **Module by module.** Each module is built completely — its **database**, **backend** and **UI** — and **tested**, before the next module starts. Nothing is split by layer between people; both members work on whole modules.
- **Tested at the end of every module.** A module is complete only when its test files are written and pass: API/service tests (Jest + Supertest) and UI tests (Vitest + React Testing Library). Its cases go into `docs/TEST_TABLE.md` (input, expected, actual) and real faults into `docs/BUG_LOG.md`.
- **Database grows with the modules.** Each module adds its own numbered SQL file in `database/schema/` (tables, constraints, triggers, views, functions, procedures, indexes) and its seed data in `database/seed/`. `npm run db:reset` applies them in order over the direct Neon connection (`DATABASE_URL_UNPOOLED`). At delivery they are combined into the single `database/schema.sql` creation script.
- Core modules first (C-01); extended modules once the core flow works end to end.
- **Dashboards near the end** (Module 10), on real data. Until then login lands on a simple per-role home page with that role's menu.
- Rules live in services and are backed by database constraints; every business rule BR-01..15 is tested in the module that builds it.
- Layers: routes → controllers → services → repositories; models keep fields private (`#field`); controllers never touch SQL; all SQL parameterized.
- One feature branch + reviewed pull request per module (or per part of a module); `main` always works; history is never rewritten.
- Every module adds a dated entry to `PROGRESS_LOG.md`.

**Stack:** Node 20+, Express 4 (CommonJS), `pg`, `bcrypt`, `jsonwebtoken`, `helmet`, `cors`, `multer`, ESLint · React + Vite, React Router, plain CSS (mobile first, 360 px+), `EventSource`, a chart library · PostgreSQL 18 on Neon (tests on a separate Neon branch).

## Timeline (proposal §8, week 1 = 25 Nov 2026)

| Weeks | Proposal milestone | Modules |
|---|---|---|
| 1 | Repo, SRS, database design, low-fi sketches | Done |
| 2–3 | Auth, roles, events, venues, clash-free scheduling, registration, hi-fi prototype | 0, 1, 2, 3 |
| 4–5 | Payments, judging and live leaderboard, sponsorship, accommodation, reports | 4, 5, 6, 7, 8, 9 |
| 6 | Dashboards, testing wrap-up, refactoring write-up, report, tag v1.0 | 10, 11 |

---

## Module 0 — Foundations
- **Database:** `db:reset` runner, `btree_gist` extension, app settings table (platform-wide seat-hold hours; no convention dates — see "Scope decision" below).
- **Backend:** error hierarchy (`AppError` → `ValidationError`, `AuthError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `RuleViolationError`, `RateLimitError`), `DbErrorMapper`, central error handler, async wrapper, request IDs, body limits; `BaseRepository` (`findById`, `findAll`, `query`, `withTransaction`); `validate` and `rateLimit` middleware; `helmet`, CORS.
- **UI:** Vite + React app, router, `apiClient` (JWT, typed errors, 401 → login), `AuthContext`, `ErrorBoundary`. **Visual parts wait for the design chosen in Claude Design** — layout (top bar + side menu, drawer < 768 px), `FormField`, `DataTable`, toasts — and are built at the start of Module 1 with the chosen design.
- **Tests:** malformed JSON → 400; unknown error → generic 500 and server stays up; `DbErrorMapper` codes; health check; layout renders and collapses on mobile.

## Module 1 — User Management (FR-UM-01..09, BR-15)
- **Database:** `users` table, `user_role` / `gender_t` enums, unique lower(email); seeded admin.
- **Backend:** `User` hierarchy (Admin, Organizer, Participant, Judge, Sponsor) + `UserFactory`, overriding `permissions()`, `getDashboard()`, `canJoinChat()`; `AuthService` (sign-up participant/sponsor only, bcrypt 10, JWT 8 h, 5-failure lock for 15 min, disabled accounts); `authenticate` / `authorize`; profile, change password; admin user list/search, create organizer/judge, deactivate/reactivate.
- **UI:** S1 login / sign-up, profile page, admin users page, per-role home page, logout and session-expired redirect.
- **Tests:** valid sign-up; duplicate e-mail → 409; weak password → 400; sign-up as judge → 400; wrong login → 401; lock on 6th attempt; disabled → 401; wrong role → 403; no/expired token → 401; UI validation and role redirect.

## Module 2 — Events & Venue Scheduling (FR-EV-01..10, BR-01, BR-02)
- **Database:** `venues`, `events`, `event_rounds` (exclusion constraint against venue clashes), `round_criteria`; seeded venues.
- **Backend:** `Event`, `EventRound`, `TimeSlot`, `Criterion`, `Venue`; `EventService`; venue CRUD (no delete with future bookings); create event with first round, add rounds and criteria (weights = 100), status flow DRAFT → PUBLISHED → ONGOING → COMPLETED / CANCELLED, edit/cancel own events; browse/filter/search with seats left; venue day timeline. Clash and capacity check **first written in the controller, then extracted into `VenueScheduler`** (refactoring for the report — keep both commits).
- **UI:** S3 browse events, S4 event details, S9 create event + venue schedule, admin venues page.
- **Tests:** overlap → 409 naming the clash; back-to-back allowed; over capacity → 422; end before start → 400; team size > 10 → 400; weights ≠ 100 → 422; other organizer edits → 403; category filter; delete booked venue → 409; `VenueScheduler` unit tests; UI clash message.

## Module 3 — Participant Registration (FR-REG-01..09, BR-03..05)
- **Database:** `teams`, `team_members`, `registrations` (user XOR team, partial unique index), `v_event_seats`, `idx_reg_hold`, `fn_expire_holds()`.
- **Backend:** `Registration` hierarchy (Individual, Team) + `Team`; `RegistrationService` in one transaction with `SELECT … FOR UPDATE`; size, duplicate, team-name and capacity checks; 48 h hold; overlap warning; expiry job every 5 min; cancellation; organizer CSV export.
- **UI:** registration form on S4 (individual and team), "My registrations", organizer registrations list + CSV.
- **Tests:** register twice → 409; member in another team → 409; oversized team → 422; full → 422; draft event → 422; hold expiry frees the seat; cancel after start → 422; concurrent last-seat (one wins); rollback leaves no partial rows; UI team form errors.

## Module 4 — Payments & Finance (FR-PAY-01..07, BR-06, BR-07)
- **Database:** `payments` (exactly one target, unique transaction ref, status enum).
- **Backend:** `Payment` hierarchy (Registration, Sponsorship, Accommodation) overriding `calculateAmount()` / `onVerified()`; server-computed fees; submit with method, reference and receipt (JPG/PNG/PDF ≤ 2 MB, stored outside web root); verify / reject with reason; verify confirms the registration; refund-pending on cancel; history and admin filters.
- **UI:** S5 payment + history, organizer/admin "Verify payments".
- **Tests:** client amount ignored; reused reference → 409; 5 MB / .exe → 400; other organizer verifies → 403; verify → CONFIRMED; pay again → 409; expired hold → 422; polymorphism unit tests; UI upload errors.

> **Order changed (2026-12-09):** Modules 5–7 follow the SRS numbering (M5 Judge & Evaluation, M6 Event Chat, M7 Live Updates & Notifications), so live updates are built last and wired into payments, registrations, results and chat at once.

## Module 5 — Judge & Evaluation (FR-JDG-01..06, FR-LIVE-01, BR-08..10)
- **Database:** `judge_assignments`, `scores`, `trg_score_within_max`, `v_round_leaderboard`, `event_winners` (publishing runs in one service transaction instead of a stored procedure).
- **Backend:** `Score`, `ScoringService`; assign judges; judges see only assigned rounds and confirmed registrations; score upsert, weighted total, average, ranks with ties (1, 1, 3); publish locks scores, records 1st–3rd winners, notifies; participant breakdown after publish; leaderboard refreshes every 15 s until Module 7 makes it live.
- **UI:** judge assignment (organizer), S7 judge scoring, S8 live leaderboard, results on the event page.
- **Tests:** unassigned judge → 403; marks above max → 400; edit after publish → 422; 8.0 + 9.0 → 8.50; tie ranks; breakdown before publish → 403; UI marks validation.

## Module 6 — Event Chat (FR-CHAT-01..10, BR-11, BR-12)
- **Database:** `chat_messages` (soft delete, length check, `idx_chat_event`).
- **Backend:** `ChatMessage`, `ChatService`: membership via `canJoinChat()`, latest 50 + paging, send 1–1000 chars, 5 msgs / 10 s, soft delete and moderation, read-only after the event; unread counts; polling until Module 7 delivers messages live on `chat:{eventId}`.
- **UI:** S6 event chat (chat list with unread counts, messages with role/team badges, members, moderation).
- **Tests:** pending participant → 403; empty / 1001 chars → 400; 6th message in 10 s → 429; completed event → 422; delete other's → 403; organizer delete → "Message removed"; `<script>` shown as text; paging.

## Module 7 — Live Updates & Notifications (FR-LIVE-01..04)
- **Database:** `notifications`.
- **Backend:** `LiveUpdateHub` (`Map<channel, Set<Response>>`), `GET /api/live` SSE with short-lived token, heartbeat, channel authorization; `NotificationService`; notifications for schedule changes, payment verified/rejected, registration confirmed/expired; live seats-left and status; live leaderboard (from Module 5) and live chat (from Module 6).
- **UI:** `liveClient` (reconnect, polling every 15 s after 3 failures, "live updates paused" hint), notification bell with unread count, LIVE markers on seats and statuses.
- **Tests:** subscriber receives a published event; unauthorized channel refused; register → seats pushed; verify → payer notified; mark as read; UI polling fallback.

**Milestone — core complete:** sign up → register → pay → verified → chat → scored → results, all live. Tag `v0.5`.

## Module 8 — Sponsorship (FR-SPN-01..04, BR-14) — Extended
- **Database:** `sponsorship_packages` (Title, Gold, Silver, Bronze, Media Partner), `sponsorships`, `sponsorship_deliverables`; seeded packages.
- **Backend:** `SponsorshipService`: package editing (admin), choose package + accept contract, slot limits, payment → ACTIVE, deliverables from benefits, status updates.
- **UI:** packages page, sponsor deliverables, organizer deliverables, admin package editor.
- **Tests:** sold out → 409; terms not accepted → 400; verify → ACTIVE with deliverables; deliverable update visible to sponsor.

## Module 9 — Accommodation & Reports — Extended
- **Database:** `rooms`, `accommodation_requests`, `room_allocations`, `trg_room_capacity`, `sp_check_out_room`, `v_venue_utilisation`; seeded rooms.
- **Backend:** `Room`, `AccommodationAllocator` (Single/Double/Dormitory, nightly charge, allocation by availability, type, occupants and gender, wait-list, manual allocation, check-in/out, live room availability); `ReportService` (participation, venue utilisation, revenue, occupancy, demographics, results; date filters, CSV; organizer sees own events only).
- **UI:** accommodation request and status, organizer rooms and check-in/out, reports with charts and CSV export.
- **Tests:** no confirmed registration → 422; second request → 409; charge calculation; gender mismatch → WAITLISTED; overfull → 422; check-out frees a place; utilisation 3 h → 25%; revenue totals; organizer export scoped.

## Module 10 — Dashboards
- **Backend:** dashboard endpoints served through each role's `getDashboard()`.
- **UI:** Participant (S2), Organizer, Judge, Sponsor and Admin dashboards with charts, replacing the per-role home pages.
- **Tests:** each role sees only its own dashboard; figures match the database.

## Module 11 — Delivery
- Combine the module SQL files into `database/schema.sql`; full test-suite run; finalise test table (≥ 15 cases) and bug log (≥ 5 faults with fixing commits); refactoring write-up.
- `docs/API.md`, README (description, stack, setup, database setup, members, screenshots), NFR checks (360–1920 px, Lighthouse ≥ 90, load test), hi-fi prototype export + link.
- Report, SRS/SDS updates where the build differs (e.g. PostgreSQL 18), tag `v1.0`, deliverable zip.

## Scope decision (2026-12-08): Eventide is a general multi-event platform

The SRS was written as "the NASCON Event Management System" and ties every event to one convention's dates (FR-EV-02 "times inside the convention dates", FR-ACC-01 "dates within the convention dates"). The user decided Eventide is **not** tied to NASCON or to any single convention: organizers list any number of independent events and participants register for the ones they choose. So:

- No convention name or dates exist anywhere. `app_settings` keeps only platform-wide rules (seat-hold hours).
- FR-EV-02 (Module 2): an event's own start/end times are validated (end after start, not in the past when published); there is no outer convention window.
- FR-ACC-01 (Module 9, decided 2026-12-10): check-in no earlier than the day before the first event the participant is confirmed in; check-out by 12:00 noon the day after the last; the stay is counted in nights. The Admin runs the hostel (rooms, prices, payments, manual allocation); organizers check in and out the guests of their own events.
- No NASCON or Bahria University branding in the app.
