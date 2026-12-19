# DAYFLOW — Development Log

## Status Overview
- **Current Phase:** Phase 2 — Foundation (scaffolding & dependencies)
- **Deployment Status:** Not yet deployed (awaiting MongoDB Atlas `MONGODB_URI` & Vercel env configuration)

## Completed Phases
- [x] **Phase 1 — Environment Inspection**
  - Confirmed clean git repository at `d:\Coding\DayFlow` linked to `https://github.com/HWKDS/DayFlow.git` (`main` branch, no prior commits).
  - Verified Node `v24.18.0`, npm `12.2.3`, git `2.45.1`.
  - No local `mongod`/`mongosh` or Atlas env vars detected.
  - Downloaded & normalized verified **NeetCode 150** dataset (`data/neetcode150.json`): 18 canonical topics, 150 unique problems (28 Easy, 101 Medium, 21 Hard) with real LeetCode and NeetCode URLs from `krmanik/Anki-NeetCode`.

## Pending Work
- [ ] Phase 2: Foundation (Next.js config, Tailwind tokens, UI primitives, MongoDB connection & Mongoose schemas/indexes)
- [ ] Phase 3: Authentication (login/logout/session, bcryptjs, jose HTTP-only JWT cookie, rate limiting, middleware)
- [ ] Phase 4: DSA Engine (NeetCode 150 seeding, deterministic scheduling, topic progression, problem tracking, import)
- [ ] Phase 5: Courses & Tasks (course/module/lesson CRUD & progress, custom & recurring tasks with idempotent occurrences)
- [ ] Phase 6: Frontend (Dashboard, DSA Roadmap, Courses, Tasks, Calendar/History, Analytics, Settings, Mobile nav)
- [ ] Phase 7: Integration & Testing (Vitest + in-memory MongoDB tests, typecheck, lint, browser verification, build)
- [ ] Phase 8: Deployment documentation & production build verification

## Architecture Decisions
- **Framework:** Next.js 15.5 (App Router) + React 19 + TypeScript + Tailwind CSS v4.
- **UI Primitives:** Radix UI primitives styled with shadcn/ui conventions + Lucide React icons + Recharts for analytics.
- **Database:** MongoDB Atlas via Mongoose 8 with strict schema validation, compound unique indexes, and duplicate-key (`11000`) idempotent upserts so operations work cleanly on both standalone MongoDB (tests) and Atlas replica sets.
- **Authentication:** Private single-user/admin access (no public signup). Passwords hashed with `bcryptjs` (cost 12). Sessions stored in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies signed with `jose` (HS256) so middleware & route handlers both validate securely.
- **Timezone:** Defaults to `Asia/Kolkata`. All daily plans, recurring occurrences, calendar days, and streaks are keyed by `YYYY-MM-DD` strings computed in the user's configured IANA timezone via `Intl.DateTimeFormat`.
- **Testing:** Vitest + `mongodb-memory-server` for real database-backed service tests without touching production data.

## Important File Locations
- `data/neetcode150.json` — Verified NeetCode 150 dataset (150 problems, 18 topics).
- `src/lib/models/` — Mongoose models & indexes.
- `src/services/` — Core backend business logic (DSA scheduler, tasks/recurrence, courses, dashboard, analytics, calendar).
- `src/app/api/` — Authenticated REST route handlers.
- `src/app/(app)/` — Authenticated app pages & responsive shell.
- `tests/` — Automated Vitest suite.

## Known Bugs / Blockers
- External MongoDB Atlas credentials (`MONGODB_URI`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) must be supplied in `.env.local` (and Vercel project settings) before connecting to live Atlas and deploying.

## Test Results
- Not yet executed.
