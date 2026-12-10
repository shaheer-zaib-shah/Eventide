# Eventide — REST API

All endpoints are under `/api` and take and return JSON, except the payment upload (multipart), the receipt download, CSV exports and the live stream. This list is taken from `server/src/routes/`; each route's input is checked by a zod schema in `server/src/validation/`.

## Conventions

- **Login.** `POST /api/auth/login` returns a JWT. Send it as `Authorization: Bearer <token>`. The live stream cannot send headers, so it uses a short-lived token from `POST /api/live/token` in its URL.
- **Who.** The "Who" column is the role check on the route (`authorize(...)`). "Logged in" means any role; "Anyone" needs no token. Services check ownership on top: an organizer reaches only their own events, a participant only their own registrations, and someone else's item answers 404, so its existence is not revealed.
- **Errors.** Every error has one shape: `{ "error": { "code", "message", "details" } }`. For a bad field, `details.field` names it.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Input missing or malformed |
| 401 | `AUTH_FAILED` | No token, bad token, wrong password, account locked or disabled |
| 403 | `FORBIDDEN` | Logged in, but the role may not do this |
| 404 | `NOT_FOUND` | No such item, or not yours |
| 409 | `CONFLICT` | Clashes with existing data (venue booked, duplicate, already paid, sold out) |
| 422 | `RULE_VIOLATION` | A business rule says no (dates outside the stay window, room full, event started) |
| 429 | `TOO_MANY_REQUESTS` | Login or chat rate limit |
| 503 | `SERVICE_UNAVAILABLE` | Database or file storage unreachable |

## System and accounts

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/health` | Anyone | Server and database are up |
| GET | `/settings` | Anyone | Platform settings (seat hold hours) |
| PUT | `/settings` | Admin | Change the seat hold time |
| POST | `/auth/signup` | Anyone | Sign up as a participant or sponsor |
| POST | `/auth/login` | Anyone | Log in; returns token, user and dashboard menu (30 attempts a minute per device, plus a per-account lock) |
| GET | `/users/me` | Logged in | Own profile and dashboard menu |
| PATCH | `/users/me` | Logged in | Edit own profile |
| POST | `/users/me/password` | Logged in | Change own password |
| GET | `/users` | Admin | Search accounts |
| POST | `/users` | Admin | Create an organizer or judge |
| PATCH | `/users/:id/status` | Admin | Activate or deactivate an account |
| GET | `/dashboard` | Logged in | The user's own dashboard: the widgets of their role, built for them only |

## Venues and events

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/venues` | Logged in | List venues |
| GET | `/venues/schedule` | Organizer, Admin | Bookings of venues on a day |
| POST | `/venues` | Admin | Add a venue |
| PATCH | `/venues/:id` | Admin | Edit or archive a venue |
| DELETE | `/venues/:id` | Admin | Delete a venue with no future bookings |
| GET | `/events` | Anyone | Browse published events: filter, search, page, seats left |
| GET | `/events/mine` | Organizer, Admin | Own events in every status (Admin: all) |
| GET | `/events/:id` | Anyone | Event details with rounds (drafts only for their organizer) |
| POST | `/events` | Organizer | Create an event (draft) with its first round; venue clash and capacity checked |
| PATCH | `/events/:id` | Organizer, Admin | Edit details, limits or times |
| PATCH | `/events/:id/status` | Organizer, Admin | Publish, start, complete or cancel |
| POST | `/events/:id/rounds` | Organizer, Admin | Add a round |
| PATCH | `/events/:id/rounds/:roundId` | Organizer, Admin | Edit a round |
| DELETE | `/events/:id/rounds/:roundId` | Organizer, Admin | Remove a round |
| PUT | `/events/:id/rounds/:roundId/criteria` | Organizer, Admin | Set a round's judging criteria (weights total 100) |

## Registrations and payments

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/events/:id/registrations` | Participant | Register alone or as a team leader with member e-mails; holds the seats |
| GET | `/events/:id/registrations` | Organizer, Admin | An event's registrations |
| GET | `/events/:id/registrations/export` | Organizer, Admin | The same as CSV |
| GET | `/registrations/mine` | Participant | Own registrations, each with `paymentUnderReview` |
| DELETE | `/registrations/:id` | Participant | Cancel own registration (team: the leader), before the event starts |
| GET | `/registrations/:id/payment` | Participant | What to pay for a registration, and earlier payments |
| POST | `/payments` | Participant, Sponsor | Send a payment: one of `registrationId`, `sponsorshipId`, `accommodationRequestId`, plus method, transaction reference and a screenshot (multipart field `receipt`) |
| GET | `/payments/mine` | Participant, Sponsor | Own payments |
| GET | `/payments` | Organizer, Admin | Payments to review (organizer: own events; Admin: all, including hostel stays) |
| GET | `/payments/:id` | Logged in | One payment (payer or its reviewer) |
| GET | `/payments/:id/receipt` | Logged in | Download the screenshot (payer or reviewer) |
| PATCH | `/payments/:id/verify` | Organizer, Admin | Verify: confirms the place, activates the sponsorship or gives a room |
| PATCH | `/payments/:id/reject` | Organizer, Admin | Reject with a reason; the payer can pay again |

## Judging and results

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/judges` | Organizer, Admin | Judge accounts |
| GET | `/events/:id/judging` | Organizer, Admin | Rounds of an event with their judges and progress |
| POST | `/rounds/:id/judges` | Organizer, Admin | Assign a judge to a round |
| DELETE | `/rounds/:id/judges/:judgeId` | Organizer, Admin | Remove a judge who has not scored |
| POST | `/rounds/:id/publish` | Organizer, Admin | Publish a round's results (scores then lock) |
| GET | `/judging/rounds` | Judge | Rounds assigned to the judge |
| GET | `/rounds/:id/sheet` | Judge | Entries and criteria to score in a round |
| PUT | `/rounds/:id/scores/:registrationId` | Judge | Save marks per criterion and feedback |
| GET | `/rounds/:id/leaderboard` | Anyone | A round's ranked leaderboard |
| GET | `/leaderboards` | Anyone | Rounds that have leaderboards |
| GET | `/events/:id/winners` | Anyone | An event's winners |
| GET | `/registrations/:id/results` | Participant | Own scores and feedback |

## Chat, live updates and notifications

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/chats` | Logged in | Event chats the user may join, with unread counts |
| GET | `/events/:id/chat` | Logged in (members) | Latest 50 messages, then older pages |
| GET | `/events/:id/chat/members` | Logged in (members) | Who is in the chat |
| POST | `/events/:id/chat` | Logged in (members) | Send a message (1–1000 characters, 5 per 10 s) |
| DELETE | `/chat/:messageId` | Logged in | Remove own message; organizer or Admin moderates |
| POST | `/live/token` | Logged in | Short-lived token for the stream |
| GET | `/live?token=…&channels=…` | Stream token | Server-sent events on `event:{id}`, `leaderboard:{roundId}`, `chat:{eventId}`, `user:{id}`, `hostel:1` |
| GET | `/notifications` | Logged in | Latest notifications and unread count |
| POST | `/notifications/read-all` | Logged in | Mark all read |
| POST | `/notifications/:id/read` | Logged in | Mark one read |

## Sponsorship

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/sponsorship-packages` | Logged in | Packages, with places left for an event (`?eventId=`) |
| PATCH | `/sponsorship-packages/:id` | Admin | Edit a package's price, places and benefits |
| POST | `/sponsorships` | Sponsor | Choose a package for an event and accept the contract terms |
| GET | `/sponsorships/mine` | Sponsor | Own sponsorships with deliverables |
| GET | `/sponsorships` | Organizer, Admin | Sponsorships of own events (Admin: all) |
| POST | `/sponsorships/:id/cancel` | Sponsor | Cancel an unpaid sponsorship |
| GET | `/sponsorships/:id/payment` | Sponsor | What to pay for a sponsorship |
| PATCH | `/deliverables/:id` | Organizer, Admin | Set a deliverable to pending, in progress or delivered |

## Accommodation

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/accommodation` | Participant | Allowed stay dates, prices, places free tonight and the current request |
| POST | `/accommodation/requests` | Participant | Ask for a room type and dates (from the day before the first confirmed event to 12:00 the day after the last) |
| POST | `/accommodation/requests/:id/cancel` | Participant | Withdraw an unpaid or wait-listed request |
| GET | `/accommodation/requests/:id/payment` | Participant | What to pay for the stay (nights × nightly price) |
| GET | `/accommodation/requests` | Organizer, Admin | Stays (organizer: guests confirmed in own events) |
| POST | `/accommodation/requests/:id/allocate` | Admin | Place a guest in a room by hand |
| POST | `/accommodation/requests/:id/check-in` | Organizer, Admin | Check a guest in |
| POST | `/accommodation/requests/:id/check-out` | Organizer, Admin | Check a guest out; frees the place and fills the waiting list |
| GET | `/rooms` | Admin | Rooms with guests tonight |
| POST | `/rooms` | Admin | Add a room |
| PATCH | `/rooms/:id` | Admin | Edit, close or reopen a room |
| GET | `/hostel` | Admin | Nightly prices and payment details |
| PUT | `/hostel` | Admin | Change them (new prices apply to new requests only) |

## Reports

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/reports/:type?from=&to=&format=json\|csv` | Organizer, Admin | `participation`, `venues`, `revenue`, `occupancy` (Admin only), `results`; organizers see only their own events; `format=csv` downloads the report |
