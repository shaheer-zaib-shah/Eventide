# Eventide — Test Table

Rows are added when each module is completed. "Actual" is the observed result of the automated test run named in "Test". Server tests: `cd server && npm test` (Jest + Supertest, Neon `test` branch). Client tests: `cd client && npm test` (Vitest + React Testing Library).

**Where the tests are (from 2026-12-09).** Every test file sits beside the file it tests. Rows written before that date name the old grouped files; this is where those tests now live:

| Old name in the rows below | File now |
|---|---|
| server `api/auth`, `api/users`, `api/events`, `api/registrations`, `api/payments`, `api/system` | `server/src/routes/<name>Routes.test.js` (e.g. `routes/paymentRoutes.test.js`) |
| server `api/errorHandling` | `server/src/middleware/errorHandler.test.js` |
| server `db/foundation`, `db/users`, `db/events`, `db/registrations`, `db/payments` | `database/schema/000_foundation.test.js`, `010_users.test.js`, `020_events.test.js`, `030_registrations.test.js`, `040_payments.test.js` |
| server `unit/middleware` | `server/src/middleware/validate.test.js`, `rateLimit.test.js` |
| server `unit/errors` | `server/src/errors/AppError.test.js`, `DbErrorMapper.test.js` |
| server `unit/users` | `server/src/models/users/User.test.js`, `UserFactory.test.js` |
| server `unit/events` | `server/src/models/events/TimeSlot.test.js`, `Event.test.js` (Event and EventRound), `server/src/services/VenueScheduler.test.js` |
| server `unit/registrations` | `server/src/models/registrations/Team.test.js`, `Registration.test.js`, `server/src/services/HoldExpiryJob.test.js` |
| server `unit/payments` | `server/src/models/payments/Payment.test.js`, `RegistrationPayment.test.js`, `Receipt.test.js`, `PaymentFactory.test.js` |
| client `pages` | `client/src/pages/LoginPage.test.jsx`, `SignupPage`, `ProfilePage`, `AdminUsersPage`, `AdminSettingsPage`, `client/src/components/AppLayout.test.jsx` |
| client `events` | `client/src/pages/BrowseEventsPage.test.jsx`, `EventDetailsPage`, `MyEventsPage`, `CreateEventPage`, `ManageEventPage`, `VenueSchedulePage`, `AdminVenuesPage` |
| client `registrations` | `client/src/components/RegisterPanel.test.jsx`, `client/src/pages/MyRegistrationsPage.test.jsx`, `EventRegistrationsPage.test.jsx` |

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

## Module 1 — User Management

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|---|---|---|---|---|---|---|
| T1-01 | FR-UM-01 sign-up | Valid participant form | 201, active, can log in at once | as expected | Pass | server `api/auth` |
| T1-02 | FR-UM-01 sponsor sign-up | Valid sponsor form with company | 201 with `companyName` | as expected | Pass | server `api/auth` |
| T1-03 | NFR-03 password storage | Sign-up, read row | bcrypt hash, cost 10, no plain text | `$2b$10$…` | Pass | server `api/auth` |
| T1-04 | FR-UM-02 duplicate e-mail | Same e-mail in upper case | 409 "Email already registered" | as expected | Pass | server `api/auth` |
| T1-05 | FR-UM-02 race | Two sign-ups with one e-mail at once | One 201, one 409 | as expected | Pass | server `api/auth` |
| T1-06 | FR-UM-02 weak password | `abc`, `onlyletters` | 400 field messages | "must be at least 8 characters", "must contain at least one digit" | Pass | server `api/auth` |
| T1-07 | FR-UM-03 / BR-15 | Sign-up as judge, organizer, admin | 400 on `role` | as expected | Pass | server `api/auth` |
| T1-08 | Role-specific fields | Participant without university; sponsor without company | 400 naming the field | as expected | Pass | server `api/auth` |
| T1-09 | FR-UM-04 login | Right credentials | 200, JWT with ID + role, 8 h expiry, role menu | as expected | Pass | server `api/auth` |
| T1-10 | FR-UM-04 same message | Wrong password / unknown e-mail | Both 401 "Invalid email or password" | as expected | Pass | server `api/auth` |
| T1-11 | NFR-04 injection | `' OR '1'='1' --` as e-mail | 401, no bypass | as expected | Pass | server `api/auth` |
| T1-12 | FR-UM-05 lock | 5 wrong passwords, then right one | 5th and 6th: "Account locked, try again in 15 minutes" | as expected | Pass | server `api/auth` |
| T1-13 | FR-UM-05 unlock | Lock moved into the past, right password | 200, counter reset | as expected | Pass | server `api/auth` |
| T1-14 | FR-UM-09 expired token | JWT issued 9 h ago | 401 "Your session has expired…" | as expected | Pass | server `api/auth` |
| T1-15 | FR-UM-06 forged / no token | Other secret; no header | 401 | as expected | Pass | server `api/auth` |
| T1-16 | FR-UM-06 wrong role | Participant calls admin route | 403 | as expected | Pass | server `api/auth` |
| T1-17 | FR-UM-08 profile | Edit name, phone, university | 200 with new values | as expected | Pass | server `api/users` |
| T1-18 | FR-UM-08 protected fields | Set `role`, or company as participant | 400 | as expected | Pass | server `api/users` |
| T1-19 | FR-UM-08 password change | Wrong current / right current / weak new | 400 / 204 and new works / 400 | as expected | Pass | server `api/users` |
| T1-20 | FR-UM-03 staff accounts | Admin creates judge, organizer | 201; judge logs in, gets judge menu | as expected | Pass | server `api/users` |
| T1-21 | FR-UM-07 list | Search by name + role; `%` search; paging | Matches only; `%` literal; total counts all | as expected | Pass | server `api/users` |
| T1-22 | FR-UM-07 deactivate | Deactivate, log in; old token; reactivate | "Account disabled"; token refused at once; works again | as expected | Pass | server `api/users` |
| T1-23 | Admin safety | Admin deactivates self / unknown user | 422 / 404 | as expected | Pass | server `api/users` |
| T1-24 | Convention settings | Admin sets dates; end before start; participant | 200 / 400 `endsOn` / 403 | as expected | Pass | server `api/users` |
| T1-25 | DB constraints | Case-only duplicate e-mail, missing role fields, bad e-mail, bad role | 23505→409, check violations, 22P02 | as expected | Pass | server `db/users` |
| T1-26 | Seeded admin | Read admin row after reset | role admin, bcrypt cost 10 | as expected | Pass | server `db/users` |
| T1-27 | SDS 3.2 polymorphism | Factory for 5 roles; `can`, `getDashboard`, `canJoinChat` | Right subclass and behaviour per role; `User` abstract | as expected | Pass | server `unit/users` |
| T1-28 | Encapsulation | `toPublicJSON()` | No hash, no lock data | as expected | Pass | server `unit/users` |
| T1-29 | Client route guard | No token / admin / participant on admin page / rejected token | Login / page / own home / token cleared | as expected | Pass | client `RequireAuth` |
| T1-30 | S1 login | Right credentials (fake API) | Role home, role menu, convention dates, token stored | as expected | Pass | client `pages` |
| T1-31 | S1 login error | 401 "Invalid email or password" | Alert with server text, password cleared | as expected | Pass | client `pages` |
| T1-32 | S1 sign-up role switch | Choose Sponsor | Company name shown; university and gender hidden | as expected | Pass | client `pages` |
| T1-33 | S1 sign-up errors | 400 with field messages | Messages under their fields, `aria-invalid` set | as expected | Pass | client `pages` |
| T1-34 | S1 sign-up success | Participant form | Only participant fields sent, logged in, home shown | as expected | Pass | client `pages` |
| T1-35 | Layout guards | Participant opens `/admin/users`; log out; unbuilt menu page | Own home; login page + token cleared; not-found inside app frame | as expected | Pass | client `pages` |
| T1-36 | Profile | Change phone; mismatched new passwords; wrong current password | Only `phone` sent + "Profile saved"; caught before API; message under field | as expected | Pass | client `pages` |
| T1-37 | Admin users page | List, deactivate, role filter, create judge | "You" on own row, badge → Inactive, `role=judge` in query, staff form sent | as expected | Pass | client `pages` |
| T1-38 | Admin settings page | Seat-hold hours 24; then a value the server refuses (500) | Only seat-hold shown, `{ seatHoldHours: 24 }` saved; server message under the field (no convention dates since the multi-event fix) | as expected | Pass | client `pages` |
| T1-39 | End to end | Real API + Vite proxy on the dev database | Admin login, sign-up, login, profile edit, search, deactivate → token refused | as expected | Pass | manual smoke script |
| T1-40 | FR-UM-09 expired session | Token rejected (401) while saving the profile | Login page with "Your session has expired. Please log in again.", token cleared; a normal logout shows no such message | as expected | Pass | client `pages` |

## Module 2 — Events & Venue Scheduling (run 2026-12-08: server 210/210, client 53/53 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|---|---|---|---|---|---|---|
| T2-01 | FR-EV-01 create | Valid team event in a free venue | 201, DRAFT, one round "Main" with the same venue and time | as expected | Pass | `api/events` |
| T2-02 | FR-EV-02 times | End before start | 400 `endsAt: must be after the start time` | as expected | Pass | `api/events` |
| T2-03 | FR-EV-02 team size | Max team size 12 | 400 `maxTeamSize: must be at most 10` | as expected | Pass | `api/events` |
| T2-04 | FR-EV-02 fields | Start in the past, fee −5, min 4 > max 3 | 400 with all three field messages | as expected | Pass | `api/events` |
| T2-05 | FR-EV-03 / BR-01 clash | Venue booked 09:00–12:00; new 10:00–13:00 | 409 "<venue> is booked 09:00–12:00 on 12 Mar 2030 by Speed Programming." | as expected | Pass | `api/events` |
| T2-06 | FR-EV-03 back-to-back | New 12:00–13:00 after 09:00–12:00 | 201 | as expected | Pass | `api/events` |
| T2-07 | FR-EV-04 / BR-02 capacity | Venue 60 seats, 30 teams × 4 | 422 "seats 60, but this event needs 120 (30 teams × 4)" | as expected | Pass | `api/events` |
| T2-08 | FR-EV-04 exactly full | Venue 60, 20 teams × 3 | 201 | as expected | Pass | `api/events` |
| T2-09 | FR-EV-05 criteria | Weights 40+25+20 = 85 | 422 "…add up to 100; these add up to 85." | as expected | Pass | `api/events` |
| T2-10 | FR-EV-05 window | Round 17:00–19:00 in a 09:00–18:00 event | 400 "Rounds must lie inside the event's time window" | as expected | Pass | `api/events` |
| T2-11 | FR-EV-05 rounds | Round with 3 criteria (50/30/20) | 201, order 2, criteria kept in order | as expected | Pass | `api/events` |
| T2-12 | FR-EV-06 ownership | Organizer B edits / adds a round to A's event | 403 "You can only change your own events." | as expected | Pass | `api/events` |
| T2-13 | FR-EV-06 re-check | Time change onto another event's slot; more teams than seats | 409 naming the clash; 422 capacity | as expected | Pass | `api/events` |
| T2-14 | FR-EV-06 move | New event times | Single Main round moves with the event | as expected | Pass | `api/events` |
| T2-15 | FR-EV-06 locked fields | Change fee after publishing | 422 "fee can only be changed while the event is a draft." | as expected | Pass | `api/events` |
| T2-16 | FR-EV-07 browse | Filter Gaming; search by title; draft | Only Gaming listed; title found case-insensitively; drafts hidden (404 to others) | as expected | Pass | `api/events` |
| T2-17 | FR-EV-08 venues | Delete venue with an upcoming booking; unused venue | 409; `{ deleted: true }` | as expected | Pass | `api/events` |
| T2-18 | FR-EV-08 capacity cut | Cut capacity below an upcoming event's 60 seats | 422; 60 allowed | as expected | Pass | `api/events` |
| T2-19 | FR-EV-08 roles | Organizer / no token adds a venue; duplicate name; capacity 0 | 403 / 401; 409; 400 | as expected | Pass | `api/events` |
| T2-20 | FR-EV-09 timeline | Two rounds on a date, one the next day | Lane shows the two in start order; empty venues listed | as expected | Pass | `api/events` |
| T2-21 | FR-EV-10 status | draft → completed; full flow to completed then edit | 422 invalid step; 422 "…is completed and can no longer be changed." | as expected | Pass | `api/events` |
| T2-22 | FR-EV-10 cancel | Cancel an event, then book its slot | 409 before, 201 after (slot released) | as expected | Pass | `api/events` |
| T2-23 | Rounds | Move round into a booked venue; delete last round; duplicate criterion name | 409; 422 "An event needs at least one round."; 400 | as expected | Pass | `api/events` |
| T2-24 | BR-01 database | Overlapping rows inserted directly | 23P01 → 409; back-to-back and inactive rounds allowed | as expected | Pass | `db/events` |
| T2-25 | Database checks | Round outside window; team size 12; solo with team sizes; venue name case | Trigger / check constraints refuse each | as expected | Pass | `db/events` |
| T2-26 | VenueScheduler | Fake repository: free slot, clash, later round, over capacity, unknown / archived venue | Venue returned; 409; "(Final)" named; 422; 400 / 422 | as expected | Pass | `unit/events` |
| T2-27 | TimeSlot / Event models | Overlap, back-to-back, contains, overnight text, seats, status steps, registration open | As specified | as expected | Pass | `unit/events` |
| T2-28 | FR-EV-07 browse (UI) | Visitor opens /events | Public frame (Log in / Sign up), card with fee, entry, venue + other venues, places left | as expected | Pass | client `events` |
| T2-29 | FR-EV-07 filter (UI) | Click the Gaming chip | `GET /events?category=gaming&page=1`, chip pressed, empty message | as expected | Pass | client `events` |
| T2-30 | Event details (UI) | Open a published event; expand round 2 | First round shows its criteria; round 2 says criteria not set; visitor sees "Log in to register"; organizer sees "Manage this event" | as expected | Pass | client `events` |
| T2-31 | Draft privacy (UI) | Participant opens a draft (server 404) | "Event not found" inside the app frame | as expected | Pass | client `events` |
| T2-32 | My events (UI) | Click the Drafts tab; participant opens /organizer/events | Only drafts listed; participant sent to own home | as expected | Pass | client `events` |
| T2-33 | FR-EV-03 venue check (UI) | Lab 01 booked 10:00–13:00, new event 09:00–12:00, then 13:00–16:00 | Clash message naming the event, Save disabled; then "Venue is free", saved as draft with the right body | as expected | Pass | client `events` |
| T2-34 | FR-EV-04 seats (UI) | 20 teams × 4 in a 60-seat lab | "Lab 01 seats 60, but this event needs 80 (20 teams × 4).", Save disabled | as expected | Pass | client `events` |
| T2-35 | Form errors (UI) | Server answers 400 `startsAt: must be in the future` | Message under Start date, field marked invalid | as expected | Pass | client `events` |
| T2-36 | FR-EV-05 criteria (UI) | Weights 60, then 60 + 40 | Total shown live, Save disabled at 60, enabled at 100; PUT body with both criteria | as expected | Pass | client `events` |
| T2-37 | FR-EV-10 status (UI) | Publish; Cancel event then confirm | Status moves to published; cancel needs "Yes, cancel it" and then hides the edit buttons | as expected | Pass | client `events` |
| T2-38 | Round clash (UI) | Add a round the server refuses (409) | Server clash message shown in the add-round form | as expected | Pass | client `events` |
| T2-39 | Venue schedule (UI) | Open /organizer/venues, click Next day | Own booking links to its manage page; next request asks for the following day | as expected | Pass | client `events` |
| T2-40 | FR-EV-08 venues (UI) | Delete a booked venue; delete a past-only venue; add a venue | 409 message shown; "archived" note; POST with facilities as a list | as expected | Pass | client `events` |

## Module 3 — Participant Registration (run 2026-12-09: server 245/245, client 60/60 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|---|---|---|---|---|---|---|
| T3-01 | FR-REG-01 register | Participant registers for a published individual event | 201 PENDING_PAYMENT, hold = now + seat-hold hours, seats left −1 | as expected | Pass | `api/registrations` |
| T3-02 | FR-REG-03 twice | Same user registers again | 409 "You are already registered for this event." | as expected | Pass | `api/registrations` |
| T3-03 | Free event | Register for a fee-0 event | 201 CONFIRMED, no hold | as expected | Pass | `api/registrations` |
| T3-04 | FR-REG-05 full | Second entry in a 1-entry event | 422 "Event is full." | as expected | Pass | `api/registrations` |
| T3-05 | Last seat race (SDS 4.4) | Two participants register for the last seat at once | One 201, one 422; seats left 0 | as expected | Pass | `api/registrations` |
| T3-06 | Wrong target | Draft event; organizer registers; team name on an individual event | 404; 403; 422 | as expected | Pass | `api/registrations` |
| T3-07 | FR-REG-02 team | Leader + 2 members for a 3–5 event | 201, seats 3, team name, leader flagged | as expected | Pass | `api/registrations` |
| T3-08 | BR-08 size | Team of 6, then of 2, for 3–5 | 422 "Team size must be 3 to 5…" | as expected | Pass | `api/registrations` |
| T3-09 | UC-05 3d e-mails | Unknown e-mail; own e-mail; e-mail twice; a staff e-mail | 400 naming the e-mail (field memberEmails) | as expected | Pass | `api/registrations` |
| T3-10 | Team name required | Team event without teamName | 400, field teamName | as expected | Pass | `api/registrations` |
| T3-11 | BR-06 member elsewhere | Member already in another team of the event | 409 "Person 3 (e-mail) is already registered for this event." | as expected | Pass | `api/registrations` |
| T3-12 | FR-REG-04 team name | "null pointers" after "Null Pointers" | 409, field teamName | as expected | Pass | `api/registrations` |
| T3-13 | FR-REG-08 member view | A team member opens My registrations | The team registration is listed | as expected | Pass | `api/registrations` |
| T3-14 | FR-REG-06 expiry | Hold set in the past, run the expiry | EXPIRED, seats +1, the person can register again | as expected | Pass | `api/registrations` |
| T3-15 | FR-REG-07 cancel | Member cancels; stranger cancels; leader cancels; cancel again | 403; 404; 200 with seat and team name freed; 422 | as expected | Pass | `api/registrations` |
| T3-16 | FR-REG-07 refund | Cancel a CONFIRMED paid registration | 200, refundDue true (payment step in Module 4) | as expected | Pass | `api/registrations` |
| T3-17 | FR-REG-07 after start | Cancel once the event has started | 422 "…already started…" | as expected | Pass | `api/registrations` |
| T3-18 | FR-REG-09 overlap | Register for an event overlapping a confirmed one | 201 with warning naming the other event and time | as expected | Pass | `api/registrations` |
| T3-19 | FR-REG-08 organizer | List own event, filter by status, other organizer / participant / Admin, CSV | 200 / filtered; 403; 403; 200; CSV header + one row per registration, formula cells neutralised | as expected | Pass | `api/registrations` |
| T3-20 | Max entries | Lower maxEntries below those registered | 422; equal to registered is allowed | as expected | Pass | `api/registrations` |
| T3-21 | Event cancelled | Cancel an event with registrations | Its registrations become CANCELLED | as expected | Pass | `api/registrations` |
| T3-22 | Database checks | Second active registration for a person; duplicate team name; bad owner, seats, missing hold | Unique index / check constraints refuse each | as expected | Pass | `db/registrations` |
| T3-23 | Trigger and view | Cancel a team registration; count seats; fn_expire_holds() | Members and team name freed; view counts pending + confirmed; ended holds EXPIRED | as expected | Pass | `db/registrations` |
| T3-24 | Registration models | Factory, seats, size message, rule order, cancel rules | As specified | as expected | Pass | `unit/registrations` |
| T3-25 | HoldExpiryJob | Run, failing run, start/stop with fake timers | Reports expiries; never throws; runs every interval until stopped | as expected | Pass | `unit/registrations` |
| T3-26 | FR-REG-01 (UI) | Participant registers for an individual event | One click; "You are registered", pending payment with hold end and time left; places reloaded | as expected | Pass | client `registrations` |
| T3-27 | FR-REG-02 (UI) | Team form: name, then members one by one | Size shown live, Register disabled until 3–5; POST body with name and e-mails; overlap warning shown | as expected | Pass | client `registrations` |
| T3-28 | Errors (UI) | Server 400 unknown e-mail, then 409 team name | Message under that member's row / under Team name, fields marked invalid | as expected | Pass | client `registrations` |
| T3-29 | Already registered (UI) | Open an event you are registered for | Box shows the registration and members, no form | as expected | Pass | client `registrations` |
| T3-30 | FR-REG-07 (UI) | Cancel from My registrations; member's view; tabs | Asks first, then DELETE and notice, card moves to Past; member sees "Only the team leader can cancel." | as expected | Pass | client `registrations` |
| T3-31 | FR-REG-08 (UI) | Organizer Registrations: picker, counts, status chip, other event | Drafts not offered; counts of active entries and people; filter; individual event lists e-mails | as expected | Pass | client `registrations` |
| T3-32 | FR-REG-08 CSV (UI) | Export CSV | File downloaded with the server's file name | as expected | Pass | client `registrations` |

## Module 4 — Payments and Finance (run 2026-12-09: server 284/284, client 71/71 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T4-01 | FR-PAY-01 quote | Payer opens what to pay for a pending registration | Amount = event fee, worked out by the server | as expected | Pass | `api/payments` |
| T4-02 | FR-PAY-01 | Submit with `amount: 1` in the request | 400 "amount: is worked out by the server; do not send it"; without it 201 with amount = fee | as expected | Pass | `api/payments` |
| T4-03 | FR-PAY-01 team | Team leader pays; a member tries | Leader 201, one fee per team; member 403 | as expected | Pass | `api/payments` |
| T4-04 | FR-PAY-02 receipt | .exe renamed .png; 5 MB PDF; PDF named `../../bank slip.exe` | 400 wrong type; 400 over 2 MB; 201 stored as `bank-slip.pdf`, download returns the same bytes | as expected | Pass | `api/payments` |
| T4-05 | FR-PAY-05 | Reuse a transaction reference (other case, spaces) | 409 on `transactionRef` | as expected | Pass | `api/payments` |
| T4-06 | UC-06 2b, 1a | Second payment while one waits; pay after the hold ended | 409; 422 "Registration expired, register again." | as expected | Pass | `api/payments` |
| T4-07 | Access | Stranger pays for someone's registration; organizer submits; method `cash` | 404; 403; 400 on `method` | as expected | Pass | `api/payments` |
| T4-08 | FR-PAY-03, 04, BR-10 | Organizer verifies | Payment VERIFIED, registration CONFIRMED, hold cleared | as expected | Pass | `api/payments` |
| T4-09 | FR-PAY-07, UC-07 | Verify again; pay again for the confirmed registration | 409; 409 "already paid and confirmed" | as expected | Pass | `api/payments` |
| T4-10 | UC-07 exceptions | Organizer of another event verifies; payer verifies; Admin verifies | 404 (not visible); 403; 200 | as expected | Pass | `api/payments` |
| T4-11 | FR-PAY-03 reject | Reject with no reason, then with a reason | 400; REJECTED with reason in payer's history; registration stays pending; payer can pay again | as expected | Pass | `api/payments` |
| T4-12 | FR-REG-06 with payments | Hold ends while a payment waits; then it is rejected | Kept pending; expires after the rejection | as expected | Pass | `api/payments`, `db/payments` |
| T4-13 | FR-REG-07 refund | Cancel a confirmed, paid registration | `refundDue: true`, payment REFUND_PENDING | as expected | Pass | `api/payments`, `db/payments` |
| T4-14 | FR-PAY-04 | Verify after the registration was cancelled | Outcome `refund_due`, nothing confirmed | as expected | Pass | `api/payments`, `unit/payments` |
| T4-15 | FR-PAY-06 | Organizer list; Admin filter by status, type, event, dates; payer history; bad filter | Own events only; filtered rows and total; own payments; participant 403; 400 | as expected | Pass | `api/payments` |
| T4-16 | DB rules | Duplicate ref, second verified/pending, reject without reason, negative amount, bad receipt type/size | Each refused by its named constraint | as expected | Pass | `db/payments` |
| T4-17 | Models | Abstract Payment, state changes, reviewer rules, receipt bytes and names, factory | As specified | as expected | Pass | `unit/payments` |
| T4-18 | FR-PAY-02 (changed) | Pay without a screenshot | 400 `receipt: attach a screenshot of the transaction` | as expected | Pass | `routes/paymentRoutes.test.js` |
| T4-19 | Payment details | Publish a paid event with no payment details; add them; clear them later; free event | 422 field `paymentDetails`; published; 422; free publishes | as expected | Pass | `routes/eventRoutes.test.js` |
| T4-20 | FR-PAY-01 | Quote a registration | Amount plus the organizer's name and payment details | as expected | Pass | `routes/paymentRoutes.test.js` |
| T4-21 | Storage | Screenshot stored under a random key; storage cap reached; saving fails after the upload; second payment while one waits | Stored; 422 and nothing stored; file removed; 409 and nothing stored | as expected | Pass | `services/PaymentService.test.js` |
| T4-22 | Storage | Local folder and S3 stores: put/get/remove, missing file, bad key, no bucket | Bytes back; null; refused; setup error | as expected | Pass | `storage/LocalFileStore.test.js`, `storage/S3FileStore.test.js` |
| T4-23 | DB rules | Receipt row: bad type, over 2 MB, same storage key twice | Refused by `payment_receipts_type`, `_size`, `_key` | as expected | Pass | `database/schema/040_payments.test.js` |
| T4-24 | UI: Pay | Amount and payment details shown; reference and screenshot required; no amount sent; reused reference; rejected reason; waiting state | As specified | as expected | Pass | `pages/PayPage.test.jsx` |
| T4-25 | UI: Verify | Pending first; screenshot inline; verify confirms; reject needs a reason; Admin type filter | As specified | as expected | Pass | `pages/VerifyPaymentsPage.test.jsx` |
| T4-26 | UI: History | Reasons and refund notes; Pay now only when nothing is being checked; status filter | As specified | as expected | Pass | `pages/MyPaymentsPage.test.jsx` |

## Module 5 — Judge and Evaluation (run 2026-12-09: server 314/314, client 82/82 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T5-01 | FR-JDG-01 | Organizer assigns a judge; same judge again; an organizer account; another organizer; a participant | 201 with the judge listed; 409; 422; 403; 403 | as expected | Pass | `routes/judgingRoutes.test.js` |
| T5-02 | FR-JDG-02 | Judge opens assigned rounds and the score sheet; an unassigned judge opens it or scores | Only assigned rounds, only confirmed entries; 403 | as expected | Pass | `routes/judgingRoutes.test.js` |
| T5-03 | FR-JDG-03, UC-08 3a | Mark 12 out of 10; a missing mark; 3 decimals | 400 naming the criterion ("Idea: marks must be between 0 and 10", "Demo: enter a mark") | as expected | Pass | `routes/judgingRoutes.test.js`, `models/judging/ScoreSheet.test.js` |
| T5-04 | FR-JDG-03 | Save a full sheet, then change it | Total 8.00, then 9.00; marks and feedback kept | as expected | Pass | `routes/judgingRoutes.test.js` |
| T5-05 | FR-JDG-04 | Judges give 8.0 and 9.0 | Round score 8.50 | as expected | Pass | `models/judging/Leaderboard.test.js`, `routes/judgingRoutes.test.js` |
| T5-06 | FR-JDG-04, BR-14 | Two entries on 8.50, one on 5.00 | Ranks 1, 1, 3; unscored entries listed last, unranked | as expected | Pass | `Leaderboard.test.js`, `050_judging.test.js` (view) |
| T5-07 | UC-09 | Leaderboard before publishing: participant, visitor, assigned judge, organizer | 403, 403, 200, 200 | as expected | Pass | `routes/judgingRoutes.test.js`, `ScoringService.test.js` |
| T5-08 | FR-JDG-05, UC-10 | Publish by another organizer or a judge; by the organizer; again | 403; 200 with winners (ties share a place); 409 | as expected | Pass | `routes/judgingRoutes.test.js` |
| T5-09 | FR-JDG-05, BR-15 | Change marks or criteria after publishing; un-publish in SQL | 422 "scores are locked"; 422; refused by `event_rounds_results_locked` | as expected | Pass | `routes/judgingRoutes.test.js`, `050_judging.test.js` |
| T5-10 | FR-JDG-06 | Participant opens own results after publishing; another participant opens them | Rank 1 of 3, 8.50, average marks per criterion, both judges' feedback, place 1; 404 | as expected | Pass | `routes/judgingRoutes.test.js` |
| T5-11 | Rules | Remove a judge who has scored; change criteria after a judge scored; score or publish before the event is ongoing | 409; 409; 422; 422 | as expected | Pass | `routes/judgingRoutes.test.js`, `ScoringService.test.js` |
| T5-12 | DB rules | Non-judge assigned; marks over max / negative / other round's criterion; pending entry scored; winner place 4 | Refused by `judge_assignments_is_judge`, `scores_within_max`, `scores_marks_min`, `scores_criterion_in_round`, `score_sheets_confirmed_entry`, `event_winners_place_range` | as expected | Pass | `database/schema/050_judging.test.js` |
| T5-13 | UI: Score teams | Saved marks and total shown; mark 12 flagged and not sent; full sheet saved with feedback; published round read-only | As specified | as expected | Pass | `pages/ScoreTeamsPage.test.jsx`, `lib/judgingFormat.test.js` |
| T5-14 | UI: Judges | Progress shown; a judge who scored has no Remove; assign; publish asks first, warns about unscored entries, locks | As specified | as expected | Pass | `pages/JudgesPage.test.jsx` |
| T5-15 | UI: Leaderboards and results | Podium and shared ranks; draft banner for staff; nothing published; own results with winner banner | As specified | as expected | Pass | `pages/LeaderboardsPage.test.jsx`, `pages/ResultsPage.test.jsx` |

## Module 6 — Event Chat (run 2026-12-09: server 350/350, client 92/92 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T6-01 | FR-CHAT-02, BR-15 | Confirmed participant, own organizer, assigned judge, admin open the chat; another organizer; no token | 200 each; 403 "You can chat only in events you are confirmed in."; 401 | as expected | Pass | `routes/chatRoutes.test.js`, `ChatService.test.js` |
| T6-02 | FR-CHAT-02 | Pending-payment participant opens chat; after verification | 403; 200 | as expected | Pass | `routes/chatRoutes.test.js` |
| T6-03 | FR-CHAT-01 | Open the chat of a draft event | 422 "The chat opens when the event is published." | as expected | Pass | `routes/chatRoutes.test.js`, `060_chat.test.js` |
| T6-04 | FR-CHAT-03 | Empty message; 1001 characters; valid message | 400; 400; 201, the other member sees it | as expected | Pass | `routes/chatRoutes.test.js`, `models/chat/ChatMessage.test.js` |
| T6-05 | FR-CHAT-04 | Event with 120 messages: open, then scroll up | First 50 (71–120) with "more"; next 50 (21–70) | as expected | Pass | `routes/chatRoutes.test.js`, `ChatService.test.js` |
| T6-06 | FR-CHAT-05 | Organizer and judge messages; participant in a team | ORGANIZER / JUDGE badges; team name shown | as expected | Pass | `ChatMessage.test.js`, `pages/ChatPage.test.jsx` |
| T6-07 | FR-CHAT-06, FR-CHAT-07 | Participant deletes another's message; organizer deletes it; sender deletes own | 403; everyone sees "Message removed", the row keeps its text and `deleted_by` | as expected | Pass | `routes/chatRoutes.test.js` |
| T6-08 | FR-CHAT-08 | 6th message in 10 s | 429 "You are sending messages too fast"; other members unaffected; allowed after the window | as expected | Pass | `routes/chatRoutes.test.js`, `ChatService.test.js` |
| T6-09 | FR-CHAT-09 | Send in a completed / cancelled event | 422 "This chat is read-only"; history still readable | as expected | Pass | `routes/chatRoutes.test.js`, `060_chat.test.js` |
| T6-10 | FR-CHAT-10 (plain text) | Send `<script>alert(1)</script>` | Stored and shown literally, never run | as expected | Pass | `routes/chatRoutes.test.js`, `pages/ChatPage.test.jsx` |
| T6-11 | FR-CHAT-10 (unread) | New message while the chat is closed; open it | Unread count +1 each; own messages not counted; 0 after opening | as expected | Pass | `routes/chatRoutes.test.js` |
| T6-12 | DB rules | Blank or 1001-char text; message in draft/completed event; edit or restore a message; delete without `deleted_by` | Refused by `chat_messages_body_length`, varchar limit, `chat_messages_event_published`, `chat_messages_read_only`, `chat_messages_immutable`, `chat_messages_deleted_pair` | as expected | Pass | `database/schema/060_chat.test.js` |
| T6-13 | UI | Badges and removed messages; send trims and clears; 429 disables Send; read-only note; 403 explains; organizer removes after confirming; older messages load | As specified | as expected | Pass | `pages/ChatPage.test.jsx`, `lib/chatFormat.test.js` |

## Module 7 — Live Updates and Notifications (run 2026-12-09: server 372 tests, all files passing — see log; client 102/102 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T7-01 | SDS 3.4 | Subscriber on a channel; publish; publish on another channel; connection closed | Receives `event: <type>` frames for its channels only; nothing after closing | as expected | Pass | `live/LiveUpdateHub.test.js` |
| T7-02 | SDS 3.4 heartbeat | Open stream for 25 s | One `: ping` comment per stream every 25 s; stops when nobody listens | as expected | Pass | `live/LiveUpdateHub.test.js` |
| T7-03 | Stream access | No token; a login token on /api/live; a stream token on the API; unknown channel; another user's channel; chat of an event you are not in | 401; 401; 401; 400; 403; 403 "You can chat only in events you are confirmed in." | as expected | Pass | `routes/liveRoutes.test.js`, `LiveService.test.js` |
| T7-04 | FR-LIVE-02 | Browser A watches an event; browser B registers | A receives `seats` | as expected | Pass | `routes/liveRoutes.test.js` |
| T7-05 | FR-LIVE-01 | Leaderboard open; judge saves a score | Viewer receives `leaderboard` and re-fetches | as expected | Pass | `routes/liveRoutes.test.js` |
| T7-06 | FR-CHAT-03 | Chat open; organizer sends a message | Member receives `chat` with the message ID | as expected | Pass | `routes/liveRoutes.test.js` |
| T7-07 | FR-LIVE-03 | Organizer verifies a payment | Payer's stream gets `notification`; bell unread +1 "Payment verified"; organizer was told "New payment to verify" | as expected | Pass | `routes/liveRoutes.test.js` |
| T7-08 | FR-LIVE-03 | Payment rejected; free registration; seat hold expires; round moved; results published | "Payment rejected" with the reason; "Registration confirmed"; "Registration expired"; "Schedule changed: …"; "Results published: …" | as expected | Pass | `routes/liveRoutes.test.js` |
| T7-09 | FR-LIVE-03 | Mark one read; another user's notification; mark all read | Unread −1; 404; 0 | as expected | Pass | `routes/liveRoutes.test.js`, `NotificationService.test.js` |
| T7-10 | Robustness | Saving a notification fails | Logged; the payment / registration action still succeeds | as expected | Pass | `NotificationService.test.js` |
| T7-11 | FR-LIVE-04 | Stream errors 3 times; server back | Reconnects with a fresh token each time; "paused" after the 3rd, retries every 15 s; "live" again on reconnect | as expected | Pass | `live/liveClient.test.js` |
| T7-12 | FR-LIVE-04 UI | 3 failures, then a reconnect | "Live updates paused." shown, then removed | as expected | Pass | `components/NotificationBell.test.jsx` |
| T7-13 | UI: bell | Unread count; panel; mark all read; open a notification; empty | As specified | as expected | Pass | `components/NotificationBell.test.jsx` |
| T7-14 | DB rules | Blank title; unknown kind; link outside the app | Refused by `notifications_title_not_blank`, the enum, `notifications_link_internal` | as expected | Pass | `database/schema/070_notifications.test.js` |

## Module 8 — Sponsorship (run 2026-12-10: server 425/425 after one Neon-timeout rerun, client 118/118 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T8-01 | FR-SPN-01 | List packages for an event; no login | Title, Gold, Silver, Bronze, Media Partner with price, benefits, slots left; 401 | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `080_sponsorship.test.js` |
| T8-02 | FR-SPN-01 | Admin edits Gold price; organizer tries; repeated benefit; empty body | New price shown; 403; 400 on `benefits`; 400 | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `SponsorshipPackage.test.js` |
| T8-03 | FR-SPN-02, UC-15 2b | Choose without ticking the terms | 400 on `acceptTerms`; nothing saved | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `SponsorshipService.test.js`, `SponsorPackagesPage.test.jsx` |
| T8-04 | FR-SPN-02, UC-15 2a | Title (1 slot) already sold for the event | 409 "Package sold out"; another event still has it | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `080_sponsorship.test.js` |
| T8-05 | FR-SPN-02 | Two sponsors race for the last Title slot | Exactly one 201, one 409 | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-06 | FR-SPN-02 | Accept the contract | PENDING_PAYMENT, acceptance time recorded; a second one for the same event 409; withdraw, then choose again | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-07 | FR-SPN-02 | Draft event; participant; free Media Partner | 404; 403; ACTIVE at once with its deliverables | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-08 | FR-SPN-03, UC-06/07 | Sponsor pays; another organizer verifies; event organizer verifies | Amount = accepted price; 404; ACTIVE with one pending deliverable per benefit; sponsor notified; paying again 409 | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `SponsorshipPayment.test.js` |
| T8-09 | FR-PAY-03 | Organizer rejects with a reason | Sponsor notified with the reason; can pay again | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-10 | Security | Another sponsor pays for / opens someone's sponsorship; both item IDs in one payment | 404; 404; 400 | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-11 | FR-SPN-04 | Organizer marks a deliverable Delivered | Sponsor sees it and the progress (1 of 3); live push; notification; other organizer 404; sponsor 403; bad status 400 | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `SponsorshipService.test.js`, `OrganizerSponsorsPage.test.jsx`, `MySponsorshipsPage.test.jsx` |
| T8-12 | FR-SPN-04 | Sponsor list per role | Organizer: own events only; Admin: all | as expected | Pass | `routes/sponsorshipRoutes.test.js` |
| T8-13 | Refunds | Event cancelled after the sponsorship was paid | Sponsorship cancelled; payment REFUND_PENDING | as expected | Pass | `routes/sponsorshipRoutes.test.js`, `080_sponsorship.test.js` |
| T8-14 | DB rules | Package ranges; deliverable on a non-active sponsorship; payment item column | Refused by the named constraints | as expected | Pass | `database/schema/080_sponsorship.test.js` |
| T8-15 | UI | Pay page; admin package editor | Sends `sponsorshipId`, not `registrationId`; edits sent and saved; server field message shown | as expected | Pass | `PaySponsorshipPage.test.jsx`, `AdminPackagesPage.test.jsx` |

## Module 9 — Accommodation and reports (run 2026-12-10: server 491/491, client 155/155 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T9-01 | FR-ACC-01 | Participant with no confirmed registration asks for a room | 422 "You need a confirmed registration…" | as expected | Pass | `routes/accommodationRoutes.test.js`, `090_accommodation.test.js`, `AccommodationService.test.js` |
| T9-02 | FR-ACC-01 | Confirmed in an event on day D; check-in D-2, check-out D+2, then D-1 to D+1 | 422 on `checkIn`, 422 on `checkOut`, then 201 | as expected | Pass | `routes/accommodationRoutes.test.js`, `AccommodationRequest.test.js`, `090_accommodation.test.js` |
| T9-03 | FR-ACC-01 | Second request while one is active; withdraw, ask again | 409; then 201 | as expected | Pass | `routes/accommodationRoutes.test.js`, `090_accommodation.test.js` |
| T9-04 | FR-ACC-02 | Double at Rs 1,200 for 2 nights | Rs 2,400 (server and database agree) | as expected | Pass | `routes/accommodationRoutes.test.js`, `AccommodationRequest.test.js`, `090_accommodation.test.js` |
| T9-05 | FR-ACC-02 | Admin changes the Single price after a request | The request keeps its price; new requests use the new one | as expected | Pass | `routes/accommodationRoutes.test.js` |
| T9-06 | FR-ACC-03 | Admin verifies the stay payment (organizer tries first) | Organizer 404; Admin: room of that type and gender given automatically | as expected | Pass | `routes/accommodationRoutes.test.js`, `AccommodationPayment.test.js` |
| T9-07 | FR-ACC-03 | Only male rooms free; female request paid | WAITLISTED; Admins notified | as expected | Pass | `routes/accommodationRoutes.test.js`, `AccommodationAllocator.test.js`, `AccommodationService.test.js` |
| T9-08 | FR-ACC-04 | Admin manually adds a 3rd guest to a Double; female guest to a male room | 422 "full"; 422 "other gender" | as expected | Pass | `routes/accommodationRoutes.test.js`, `090_accommodation.test.js` |
| T9-09 | FR-ACC-05 | Organizer checks a guest in and out (check-out before check-in; other organizer) | 422; 404; after check-out the room has one more free place | as expected | Pass | `routes/accommodationRoutes.test.js`, `090_accommodation.test.js` |
| T9-10 | FR-ACC-05 | Check-out frees a place while someone of that type waits | The wait-listed guest is placed and told | as expected | Pass | `AccommodationService.test.js` |
| T9-11 | FR-RPT-01 | Participation report | Totals equal the confirmed registrations in the database | as expected | Pass | `routes/reportRoutes.test.js`, `ReportService.test.js` |
| T9-12 | FR-RPT-02 | One 3-hour booking | 180 minutes = 25%; only 08:00-20:00 counts | as expected | Pass | `routes/reportRoutes.test.js`, `090_accommodation.test.js` |
| T9-13 | FR-RPT-03 | Revenue report | Verified total equals the verified payments in the database; pending and refund-pending shown | as expected | Pass | `routes/reportRoutes.test.js`, `ReportService.test.js` |
| T9-14 | FR-RPT-05 | Organizer exports a report | CSV holds only their own events; formula-like cells made harmless | as expected | Pass | `routes/reportRoutes.test.js`, `Report.test.js` |
| T9-15 | FR-RPT-04, FR-RPT-05 | Organizer opens occupancy; participant opens reports; bad type or date | 403; 403; 400 | as expected | Pass | `routes/reportRoutes.test.js`, `ReportService.test.js` |
| T9-16 | UI | Request form, pay page, hostel page, guests page, reports page | Charge worked out live; only fitting rooms offered; check-in/out; chart + table + CSV | as expected | Pass | `AccommodationPage.test.jsx`, `PayStayPage.test.jsx`, `AdminHostelPage.test.jsx`, `OrganizerGuestsPage.test.jsx`, `ReportsPage.test.jsx` |

## Module 10 — Dashboards (run 2026-12-10: server 501/501, client 161/161 passed)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T10-01 | SDS 3.2 getDashboard() | Each of the five roles opens `GET /api/dashboard` | Each gets only its own widgets (e.g. judge: rounds + notifications) | as expected | Pass | `routes/dashboardRoutes.test.js`, `DashboardService.test.js` |
| T10-02 | Security | `GET /api/dashboard` with no token | 401 | as expected | Pass | `routes/dashboardRoutes.test.js` |
| T10-03 | Module 10 | Organizer with 2 confirmed entries; another organizer's event with 1 | Only own event listed (2 of 40, 38 left); confirmed entries and event counts equal the database | as expected | Pass | `routes/dashboardRoutes.test.js` |
| T10-04 | S2 wireframe | Participant confirmed in one event | 1 confirmed place, no stay, its "Main" round listed as upcoming | as expected | Pass | `routes/dashboardRoutes.test.js` |
| T10-05 | Module 10 | Judge assigned to a round with 1 confirmed entry | Round listed with 1 entry, 0 scored | as expected | Pass | `routes/dashboardRoutes.test.js` |
| T10-06 | Module 10 | Admin dashboard | Accounts, accounts per role and live events equal the database | as expected | Pass | `routes/dashboardRoutes.test.js` |
| T10-07 | Module 10 | A judge's dashboard is built | No participant, organizer or admin query runs; unread chat is summed over chats | as expected | Pass | `DashboardService.test.js` |
| T10-08 | UI | Dashboards of all five roles; the API failing | Stat tiles, tables, bar charts with values, attention list, notifications; an error message with the rest of the page kept | as expected | Pass | `HomePage.test.jsx`, `BarList.test.jsx` |

## Fix 2026-12-10 — Tickets after paying (bug B-07)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| TF-01 | FR-REG-06, FR-PAY-01 | Register for a paid event, send the payment, then the organizer verifies | Before paying: `paymentUnderReview` false; after: true, dashboard 0 to pay and 1 being checked; after verifying: confirmed | as expected | Pass | `routes/paymentRoutes.test.js` |
| TF-02 | UI | Ticket with a payment under review; ticket not paid | "Payment sent", place kept, "See payment" link, no "Pay now" or countdown; the unpaid one still offers "Pay now" | as expected | Pass | `MyRegistrationsPage.test.jsx`, `HomePage.test.jsx` |

## Module 11 — Delivery: final full run (2026-12-10)

| ID | Requirement | Input | Expected | Actual | Result | Test file |
|----|-------------|-------|----------|--------|--------|-----------|
| T11-01 | Deliverable: single creation script | `database/schema.sql` and `seed.sql` compared with the module SQL files | Each equals its module files joined in order | as expected | Pass | `server/scripts/build-schema.test.js` |
| T11-02 | All modules | `npm run test:combined`: test database built only from `database/schema.sql` + `seed.sql`, then every server test | All pass | 64 suites, 505/505 tests, 1089 s | Pass | all server test files |
| T11-03 | All screens | `npm test` in `client` (client code unchanged since the B-07 fix run) | All pass | 47 files, 162/162 tests | Pass | all client test files |
| T11-04 | NFR: screens 360–1920 px | Built site; 10 pages (4 public, 6 participant) at 360, 768, 1280 and 1920 px; page width compared with window width | No sideways scrolling | First run: every signed-in page scrolled sideways by 69 px at 360 px (top bar too wide). After fix: 40/40 | Pass after fix | `client/src/styles/app.css` (top bar) |
| T11-05 | NFR: Lighthouse | Built site, Lighthouse on `/login` and `/events`, mobile and desktop | Scores ≥ 90 | First run: `/events` mobile performance 52 (layout shift 0.32, blocking font), SEO 82 (no description, no robots.txt), accessibility 92. After fixes: 100 in every category on all four runs (one `/login` mobile run gave 79, two reruns gave 100) | Pass after fix | `client/index.html`, `BrowseEventsPage.jsx`, `app.css` |
| T11-06 | NFR-01: load | autocannon, 20 s, `GET /api/events` on the test database, server on this PC, database on Neon | 95% under 500 ms | Pool 10: 50 users, avg 1053 ms. Pool 30: 50 users, 97.5% under 494 ms, 0 errors (Pass); 200 users, avg 1452 ms, 0 errors, 0 timeouts (not met: ~130 requests/s ceiling, each query ~110 ms round trip from this PC to Neon) | Partly met | `server/src/db/pool.js` |
| T11-07 | All modules, release `v1.0` | `npm test` in `server` on the final code (Module 11 and deployment changes), nothing else using the test database | All pass | 65 suites, 508/508 tests, 1064 s; client 162/162 | Pass | all server and client test files |
