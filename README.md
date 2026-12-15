# Eventide – Event Management Platform

Eventide is a web platform where organizers list events and competitions and participants register for the ones they choose. Each event has its own dates, venues and rounds. It replaces spreadsheets and messaging groups with one system that **applies the event's rules automatically**: clash-free venue booking, capacity and team-size checks, verified payments, judge scoring with a live leaderboard, an in-event chat, sponsorships, accommodation and reports.

> SEL-311 Software Construction · Complex Engineering Problem · Bahria University Islamabad · Fall 2026

## Features

| Module | Priority | Highlights |
|---|---|---|
| User Management | Core | Sign-up, login (JWT), five roles: Admin, Organizer, Participant, Judge, Sponsor |
| Events & Venue Scheduling | Core | Events in 4 categories, rounds, criteria, clash-free venue booking |
| Registration | Core | Individual and team registration, seat holds, duplicate and size checks |
| Payments | Core | Server-computed fees, payment submission and staff verification |
| Judging | Core | Criteria scoring, averaged weighted scores, ranks, winners, live leaderboard |
| Event Chat | Core | Real-time chat per event for confirmed participants, organizer and judges |
| Live Updates | Core | Server-Sent Events for leaderboard, seats, chat and notifications |
| Sponsorship | Extended | Title / Gold / Silver / Bronze / Media Partner packages, deliverables |
| Accommodation | Extended | Gender-segregated automatic room allocation, check-in/out |
| Reports | Extended | Participation, venue utilisation, revenue, occupancy, results (CSV) |

## Technology

- **Frontend:** React 19 (Vite), responsive from 360 px to 1920 px
- **Backend:** Node.js 20+ and Express 4, layered: routes → controllers → services → repositories, with models holding the business rules
- **Database:** PostgreSQL 18 on Neon (`btree_gist` for the venue-clash constraint); tables, triggers, functions, procedures and views in `database/schema.sql`
- **Files:** payment screenshots in S3-compatible object storage (Neon Object Storage), or a local folder in development
- **Real-time:** Server-Sent Events, with polling when the stream drops
- **Testing:** Jest + Supertest (server, against a separate test database), Vitest + Testing Library (client)

## Repository Structure

```
client/      React front end
server/      Express API (src/routes, middleware, controllers, services, models, repositories, errors, live)
database/    schema.sql and seed.sql (the single creation scripts), built from
             schema/ and seed/ (one numbered file per module, tests beside each)
docs/        API, test table, bug log, refactoring write-up, SRS and SDS, diagrams, wireframes, prototype, screenshots
```

## Getting Started

### Prerequisites
- Node.js 20 or later
- PostgreSQL 16 or later (we use PostgreSQL 18 on Neon): one database for development and a separate one for the automated tests, because the tests wipe theirs

### Environment
Copy `server/.env.example` to `server/.env` (development) and to `server/.env.test` (tests), and fill in the values. The example file explains each one. Never commit either file.

- `DATABASE_URL`, `DATABASE_URL_UNPOOLED`: the database (pooled for the app, direct for schema scripts)
- `JWT_SECRET`: a long random string
- `ALLOW_DB_RESET`: `true` only for a database that may be wiped (the test one)
- `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: the Admin account created at installation
- `RECEIPT_STORAGE` and the `S3_` / `AWS_` values: where payment screenshots are kept

### Database setup
Either run the two single scripts on an empty database:
```bash
psql "$DATABASE_URL_UNPOOLED" -f database/schema.sql
psql "$DATABASE_URL_UNPOOLED" -f database/seed.sql
```
or let the server build it and also create the Admin account (this drops everything first, so it refuses unless `ALLOW_DB_RESET=true`):
```bash
cd server && npm install && npm run db:reset
```
After changing a file in `database/schema/` or `database/seed/`, run `npm run db:build-schema` to rebuild the two single scripts.

### Run
```bash
cd server && npm install && npm run dev     # API on http://localhost:5000 (the UI forwards /api to it)
cd client && npm install && npm run dev     # UI on http://localhost:5173
```

### Tests
```bash
cd server && npm test                 # rebuilds the test database, then all server tests
cd server && npm run test:combined    # the same, with the database built from database/schema.sql
cd client && npm test
```

## Deployment

- **API (`server/`) on Render:** web service, root directory `server`, build `npm ci && npm run build`, start `npm start`, health check `/api/health`, region Singapore (same as the Neon database). Environment: the variables in `server/.env.example` (`NODE_ENV=production`, `RECEIPT_STORAGE=s3`, `ALLOW_DB_RESET=false`, `TRUST_PROXY=true`, `CLIENT_ORIGIN` = the Vercel address); `PORT` is set by Render.
- **Website (`client/`) on Vercel:** root directory `client`, Vite preset. `client/vercel.json` forwards `/api/*` to the Render service and sends every other path to `index.html`, so the site and the API share one address and no CORS setup is needed.
- On Render's free plan the API sleeps after 15 minutes without requests; the first request after that takes about a minute.

## Documentation

- [REST API](docs/API.md)
- [Test table](docs/TEST_TABLE.md) and [bug log](docs/BUG_LOG.md)
- [Refactoring write-up](docs/REFACTORING.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Software Requirements Specification, version 2.0](docs/Eventide_SRS.pdf)
- [Software Design Specification, version 2.0](docs/Eventide_SDS.pdf)
- High-fidelity prototype, 47 clickable screens in the final look: open `docs/prototype/index.html` in a browser
- [Low-fidelity wireframes](docs/wireframes/Eventide_LowFi_Wireframes.pdf)
- Diagrams: [version 2.0, draw.io](docs/diagrams/v2); [version 1.0 and sequence diagrams, PlantUML](docs/diagrams)
- [Progress log](PROGRESS_LOG.md)

## Screenshots

| | |
|---|---|
| **Participant dashboard**<br>![Participant dashboard](docs/screenshots/participant-dashboard.png) | **Upcoming events**<br>![Upcoming events](docs/screenshots/events.png) |
| **Organizer dashboard**<br>![Organizer dashboard](docs/screenshots/organizer-dashboard.png) | **Verify payments**<br>![Verify payments](docs/screenshots/verify-payments.png) |
| **Live leaderboard**<br>![Live leaderboard](docs/screenshots/leaderboard.png) | **Event chat, moderated by the Admin**<br>![Event chat, moderated by the Admin](docs/screenshots/event-chat.png) |

## Team

| Member | Enrollment No. | Main responsibility |
|---|---|---|
| Shaheer Zaib | 09-131242-103 | Server and database: Express API, PostgreSQL schema, authentication, business rules, API tests |
| Fahad Ali Khan | 09-131242-023 | Interface: React pages, forms and validation, live updates, prototypes, UI tests |

Instructor: Engr. Saad Mazhar Khan
