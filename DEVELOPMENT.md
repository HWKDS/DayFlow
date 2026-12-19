# DAYFLOW — Development Log

## Status Overview
- **Current Phase:** Phase 10 — Production Readiness, Deployment Preparation & Collapsible Sidebar complete
- **Deployment Status:** Codebase production-ready, clean build verified, ready to push `main` and deploy on Vercel with production environment variables.

## Completed Phases
- [x] **Phase 1 — Environment Inspection**
  - Git repository at `d:\Coding\DayFlow` linked to `https://github.com/HWKDS/DayFlow.git` (`main`).
  - Verified Node `v24.18.0`, npm `12.2.3`, git `2.45.1`.
  - Downloaded & normalized verified **NeetCode 150** dataset (`data/neetcode150.json`): 18 topics, 150 unique problems (`28 Easy`, `101 Medium`, `21 Hard`).
- [x] **Phase 2 — Foundation**
  - Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI, Recharts, Lucide React.
  - 11 Mongoose models with validation and unique compound indexes (`User`, `UserSettings`, `DSAProblem`, `DSAProgress`, `DailyPlan`, `Course`, `CourseLesson`, `Task`, `TaskOccurrence`, `ActivityLog`, `VisualizerSolution`).
- [x] **Phase 3 — Authentication & Security**
  - Single-owner login (no public registration), `bcryptjs` (cost 12), HTTP-only HS256 JWT cookies (`jose`), login rate limiting (`src/lib/rate-limit.ts`), Zod validation, `requireAuth()` across all 24 non-auth API routes, Next.js middleware, and security headers.
- [x] **Phase 4 — NeetCode 150 DSA Engine**
  - Idempotent seeding, deterministic daily scheduler, carryover preservation, `{ userId, date }` unique index, Locked/Active/Completed topic progression, reopen, notes, revision flag, time tracking, and JSON import.
- [x] **Phase 5 — Courses & Tasks**
  - Course/module/lesson CRUD with automatic progress recalculation and Today scheduling.
  - One-time and recurring tasks (daily/weekly/custom) with independent `TaskOccurrence` records preserving history.
- [x] **Phase 6 — Frontend**
  - Responsive Linear/Notion-inspired UI with light/dark themes, Quick Add (`⌘K`), Dashboard, DSA Roadmap, Courses, Tasks, Calendar/History, Analytics (Recharts + 365-day heatmap), and Settings.
- [x] **Phase 7–8 — Integration, Testing & Initial Docs**
  - Automated Vitest suite backed by `mongodb-memory-server`, local production build verified, `README.md` & `DEVELOPMENT.md` created.
- [x] **Phase 9 — Interactive Code Visualizer & Execution Canvas (`/visualizer`)**
  - `VisualizerSolution` Mongoose model + authenticated REST APIs + `acorn`/`astring` AST tracer capturing real `Set`/`Map`/`Array` operations (`before`/`after`/`result`) and `arrayAccesses`.
  - Browser-only isolated execution inside opaque-origin `<iframe sandbox="allow-scripts">` + Blob Web Worker with disabled network globals, CSP `connect-src 'none'`, hard `worker.terminate()` timeouts, and step/depth/size limits.
  - `ExecutionCanvas.tsx` DOM/SVG visualizer (arrays, strings, stacks/queues, Sets, Maps, two pointers, sliding windows, dual duplicate highlighting), container-only `scrollTop` active-line sync (fixed `scrollIntoView()` document scrolling), and collapsible Inspector panel.
  - Fixed NVIDIA NIM `AbortError` (`15,822ms` → `~1.4s`) by disabling extended thinking by default (`chat_template_kwargs.enable_thinking = false`), adding configurable `NVIDIA_NIM_TIMEOUT_MS` (default `30000ms`), `maxDuration = 60`, focused code window payload, structured 4-part JSON parsing, HTTP `504` timeout handling, client-side caching, Retry button, and deterministic offline fallback.
- [x] **Phase 10 — Production Readiness, Security Audit & Collapsible Sidebar**
  - Implemented completely hideable desktop sidebar in `AppShell.tsx` (`-translate-x-full pointer-events-none invisible`, zero blank space via `lg:pl-0`, expanded `max-w-[1440px]` main container), `localStorage` persistence via `src/lib/sidebar-preference.ts` without hydration mismatch, `Ctrl+B` / `Cmd+B` shortcut guarded against inputs/editors, accessible `aria-label`/`aria-expanded`/`aria-controls`, and independent mobile drawer & bottom nav preserved.
  - Added independent **Hide/Show Inspector** toggle in `VisualizerClient.tsx`.
  - Cleaned `src/lib/db.ts`: removed temporary diagnostic `console.log` and verified standard `mongodb://` replica-set URI connects cleanly without global `dns.setServers()`.
  - Added `src/lib/env.ts` for secret-safe environment validation (`validateEnv()`).
  - Updated `src/app/api/auth/login/route.ts` to only run one-time bootstrap when `User.estimatedDocumentCount() === 0` (no seeding on every login/cold start).
  - Documented serverless in-memory rate-limiting limitation in `src/lib/rate-limit.ts` and updated `.env.example` with `NVIDIA_NIM_TIMEOUT_MS`.
  - Audited all 26 API route files: 24/24 non-auth routes call `requireAuth()`, 0 `NEXT_PUBLIC_` secret leaks, 0 server env refs in `src/components/`, `.env.local` excluded from Git tracking.
  - Added `tests/phase10.readiness.test.ts` (6 tests).

## Important File Locations
- `data/neetcode150.json` — Verified NeetCode 150 dataset (150 problems, 18 topics).
- `scripts/seed.ts` — Explicit idempotent CLI seed script.
- `src/lib/db.ts` — Serverless-safe cached MongoDB connection.
- `src/lib/env.ts` — Secret-safe environment validator.
- `src/lib/sidebar-preference.ts` — Safe `localStorage` sidebar visibility helper.
- `src/lib/models/` — 11 Mongoose models & indexes.
- `src/lib/visualizer/` — AST instrumenter, runtime tracer, sandboxed iframe Worker runner, presets, heuristics.
- `src/services/` — Core backend business logic (`dsa`, `course`, `task`, `dashboard`, `calendar`, `analytics`, `visualizer`, `visualizer-ai`, `bootstrap`).
- `src/components/layout/AppShell.tsx` — Collapsible desktop sidebar + independent mobile navigation.
- `tests/` — Vitest automated test suite (7 files).

## Test Results
- `tests/dsa.service.test.ts` — **6 passed / 6**
- `tests/task.service.test.ts` — **3 passed / 3**
- `tests/course.service.test.ts` — **1 passed / 1**
- `tests/auth.security.test.ts` — **3 passed / 3**
- `tests/visualizer.engine.test.ts` — **16 passed / 16**
- `tests/visualizer.service.test.ts` — **4 passed / 4**
- `tests/phase10.readiness.test.ts` — **6 passed / 6**
- **Total: 39 passed / 39 (7/7 files)**

## Remaining Manual Deployment Steps
1. Review and commit/push `main` to `https://github.com/HWKDS/DayFlow`.
2. Import the repository into Vercel and configure the 5 required env vars (`MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) plus optional `NVIDIA_*` vars.
3. Ensure MongoDB Atlas database user (`readWrite` on `dayflow`) and network access rules are configured (note: `0.0.0.0/0` carries broader exposure than Static IPs / PrivateLink).
4. Run `npm run seed` once against production Atlas if starting from an empty database (or sign in once on the deployed URL).

## Known Limitations / Notes
- In-memory login rate limiter (`src/lib/rate-limit.ts`) is per warm serverless instance on Vercel; use Upstash Redis / Vercel KV for global distributed enforcement.
- Code Visualizer executes synchronous JavaScript only; TypeScript/Python/C++/Java remain saved-only.
- Live authenticated browser check of the collapsible sidebar in the built-in browser pane requires signing in at `/login` first.
