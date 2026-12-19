# DAYFLOW — Development Log

## Status Overview
- **Current Phase:** Phase 8 — Ready for MongoDB Atlas & Vercel Deployment
- **Deployment Status:** Production build verified locally; ready for live MongoDB Atlas env vars (`MONGODB_URI`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) and Vercel deployment.

## Completed Phases
- [x] **Phase 1 — Environment Inspection**
  - Clean git repository at `d:\Coding\DayFlow` linked to `https://github.com/HWKDS/DayFlow.git` (`main`).
  - Verified Node `v24.18.0`, npm `12.2.3`, git `2.45.1`.
  - Downloaded & normalized verified **NeetCode 150** dataset (`data/neetcode150.json`): 18 canonical topics, 150 unique problems (`28 Easy`, `101 Medium`, `21 Hard`) with real LeetCode & NeetCode URLs from `krmanik/Anki-NeetCode`.
- [x] **Phase 2 — Foundation**
  - Next.js 15.5 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Radix UI primitives + Recharts + Lucide React.
  - All 10 Mongoose models with validation and unique compound indexes (`User`, `UserSettings`, `DSAProblem`, `DSAProgress`, `DailyPlan`, `Course`, `CourseLesson`, `Task`, `TaskOccurrence`, `ActivityLog`).
- [x] **Phase 3 — Authentication & Security**
  - Private single-owner login (no public registration).
  - Password hashing with `bcryptjs` (cost 12).
  - Signed HS256 JWT stored in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies via `jose`.
  - Login rate limiting (`src/lib/rate-limit.ts`), Zod request validation, live MongoDB user verification on every authenticated API route, and route-protecting `src/middleware.ts`.
  - Security headers configured in `next.config.ts`.
- [x] **Phase 4 — NeetCode 150 DSA Engine**
  - Idempotent seeding (`scripts/seed.ts` and `ensureNeetCode150Seeded()`).
  - Deterministic daily scheduler preserving carryover assignments, preventing duplicates via unique index `{ userId, date }`, keeping `assigned` distinct from `solved`, supporting target increases without removals, manual extra assignments, reopen, notes, revision flag, time tracking, and JSON import.
- [x] **Phase 5 — Courses & Tasks**
  - Course CRUD, module management, lesson CRUD, automatic module/course/overall progress recalculation, and scheduling lessons straight to Today's Dashboard.
  - General Task CRUD with one-time, daily, weekly (weekday picker), and custom recurrence rules; idempotent `TaskOccurrence` generation (`{ userId, taskId, date }`) preserving historical completions independently.
- [x] **Phase 6 — Frontend**
  - Responsive Linear/Notion-inspired UI with light/dark theme toggle, desktop persistent sidebar, mobile top bar + drawer + bottom nav, and global `Quick Add` dialog (`⌘K` / `Ctrl+K`).
  - Pages implemented: `/` (Dashboard with optimistic checkbox updates & rollback), `/dsa`, `/courses`, `/tasks`, `/calendar` (Calendar + History tabs), `/analytics` (Recharts + 365-day heatmap + streaks), `/settings` (preferences, topic ordering, categories, JSON/CSV export, DSA import), and `/login`.
- [x] **Phase 7 — Integration, Automated Tests & Build**
  - `npm run typecheck`: Passed (0 errors).
  - `npm run lint`: Passed (0 errors, 0 warnings after cleanup).
  - `npm run build`: Passed cleanly (exit code 0). Note: minor non-blocking Next.js Edge Runtime warning from `jose`'s unused `deflate.js` helper.
  - `npm test`: **4/4 test files, 13/13 tests passed** against real in-memory MongoDB (`mongodb-memory-server`).
  - Browser verification (`http://localhost:3000`): Unauthenticated `/` redirects cleanly to `/login`, 0 console errors, dark/light theme toggle verified, mobile viewport (`390x844`) verified with no horizontal overflow.

## Remaining User Setup (External Credentials)
1. Create `.env.local` from `.env.example` and set:
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `MONGODB_DB=dayflow`
   - `AUTH_SECRET` (random 32+ char string)
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
2. Run `npm run seed` locally (or sign in once after starting the app).
3. Push to GitHub and import into Vercel, adding the same 5 environment variables in Vercel Project Settings.

## Important File Locations
- `data/neetcode150.json` — Verified NeetCode 150 dataset (150 problems, 18 topics).
- `scripts/seed.ts` — CLI seed script for NeetCode 150 & admin account.
- `src/lib/models/` — All 10 Mongoose schemas & indexes.
- `src/services/` — Business logic (`dsa.service.ts`, `task.service.ts`, `course.service.ts`, `dashboard.service.ts`, `calendar.service.ts`, `analytics.service.ts`, `bootstrap.ts`).
- `src/app/api/` — Authenticated REST route handlers.
- `src/app/(app)/` — Protected application pages.
- `tests/` — Vitest automated test suite (`dsa`, `task`, `course`, `auth.security`).

## Test Results
- `tests/dsa.service.test.ts` — **6 passed / 6**
- `tests/task.service.test.ts` — **3 passed / 3**
- `tests/course.service.test.ts` — **1 passed / 1**
- `tests/auth.security.test.ts` — **3 passed / 3**
- **Total: 13 passed / 13 (4/4 files)**

## Known Notes
- Next.js emits a non-blocking warning during `next build` because `jose` includes `deflate.js` in its webapi barrel import used by Edge Middleware. HS256 JWT verification does not use compression APIs and works cleanly at runtime.
- Authenticated live dashboard/CRUD browsing against MongoDB Atlas requires the user's `MONGODB_URI` in `.env.local`.
