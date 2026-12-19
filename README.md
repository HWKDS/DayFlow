# DAYFLOW

Personal daily productivity, **NeetCode 150** DSA preparation, **Interactive Code Visualizer**, and learning management system built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **MongoDB Atlas (Mongoose)**, and **Recharts**.

> **Central question:** *What do I need to complete today?*

## Features

- **Collapsible Desktop Sidebar** — Completely hide or restore the sidebar with the header button or `Ctrl+B` / `Cmd+B` (safely disabled while typing in inputs/editors). Persisted in `localStorage` without hydration mismatches; main content expands cleanly to fill the full viewport width. Mobile drawer and bottom navigation work independently.
- **Main Daily Dashboard (`/`)** — Unified checklist across DSA Practice, Courses & Learning, Personal Tasks, and Other Activities with live MongoDB counts, optimistic updates with automatic rollback, and a global **Quick Add** modal (`⌘K` / `Ctrl+K`).
- **NeetCode 150 DSA Engine (`/dsa`)** — Verified dataset of all **150 problems across 18 canonical topics** (`28 Easy / 101 Medium / 21 Hard`) with real LeetCode & NeetCode links, deterministic daily auto-scheduling (default 2/day), carryover preservation, Locked → Active → Completed topic progression, personal notes, time tracking, revision flags, reopen support, and a GitHub-style contribution heatmap.
- **Interactive Code Visualizer (`/visualizer`)** — Isolated browser-sandboxed JavaScript execution tracer (`acorn` + `astring` inside an opaque-origin `<iframe sandbox="allow-scripts">` + Web Worker) with an **Execution Canvas** (indexed arrays, strings, Stacks/Queues, Sets, Maps, auto-detected two pointers, sliding windows, dual duplicate highlighting), synchronized code highlighting (container-only `scrollTop`, zero unwanted document scrolling), collapsible Inspector panel, playback controls (`0.5x–4x`, timeline slider), saved multi-solution persistence in MongoDB, and optional **NVIDIA NIM** trace-grounded 4-part explanations.
- **Courses & Learning (`/courses`)** — Track Udemy, YouTube, Coursera, documentation, or custom courses with modules, lessons, automatic progress recalculation, and one-click **"Today"** scheduling.
- **Task Manager (`/tasks`)** — One-time and recurring tasks (daily, weekly with weekday selection, or custom interval) with independent historical `TaskOccurrence` records, priorities, categories, deadlines, pause/resume, archive/restore, and editing.
- **Calendar & History (`/calendar`)** — Interactive monthly calendar displaying DSA assignments, lessons, tasks, and overdue indicators, plus a dedicated History tab.
- **Analytics (`/analytics`)** — Real database-backed Recharts visualizations: 7-day / 30-day activity breakdown, DSA topic & difficulty progress, course progress, task category distribution, completion rates, time recorded, and activity streak.
- **Settings (`/settings`)** — Daily DSA target, timezone (default `Asia/Kolkata`), theme (light/dark/system), auto-scheduling toggles, custom topic order, task categories, JSON/CSV exports, and JSON DSA dataset import.
- **Private Security** — Single-owner login (no public registration), `bcryptjs` password hashing (cost 12), HTTP-only HS256 JWT session cookies (`jose`), Next.js middleware protection, `requireAuth()` on all 24 non-auth API routes, Zod validation, login rate limiting, and security headers.

## Tech Stack

- **Frontend:** Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI primitives, Lucide React, Recharts, `next-themes`, `sonner`
- **Backend:** Next.js Route Handlers, Node.js, TypeScript, Zod, modular service layer (`src/services/`)
- **Database:** MongoDB Atlas + Mongoose 8 (11 models with unique compound indexes)
- **Visualizer Sandbox:** `acorn` + `astring` AST instrumenter, opaque-origin iframe + Blob Web Worker (`connect-src 'none'`), optional NVIDIA NIM (`fetch`)
- **Testing:** Vitest + `mongodb-memory-server`
- **Deployment:** Vercel + MongoDB Atlas + GitHub

## Environment Variables

Copy `.env.example` to `.env.local` for local development. **Never commit `.env.local` or real secrets.**

### Required

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string (`mongodb://` replica-set URI or `mongodb+srv://...`) |
| `MONGODB_DB` | Database name (e.g. `dayflow`) |
| `AUTH_SECRET` | Random secret (min 32 chars): `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `ADMIN_EMAIL` | Private login email |
| `ADMIN_PASSWORD` | Private login password (min 8 chars recommended) |

### Optional (Code Visualizer AI Explanations)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NVIDIA_API_KEY` | *(unset — offline mode)* | Server-side NVIDIA NIM API key |
| `NVIDIA_NIM_MODEL` | `meta/llama-3.1-70b-instruct` | Model ID (e.g. `nvidia/nemotron-3.5-super-vl-120b-a12b`) |
| `NVIDIA_NIM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible NIM base URL |
| `NVIDIA_NIM_TIMEOUT_MS` | `30000` | Request timeout in ms (`3000`–`55000`) |

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env.local   # Fill in the 5 required variables
npm run seed                 # Idempotently seeds NeetCode 150 & admin user
npm run dev                  # http://localhost:3000
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js development server (Turbopack) |
| `npm run build` | Build production bundle |
| `npm run start` | Run production server locally |
| `npm run typecheck` | Run TypeScript compiler check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm test` | Run automated Vitest suite (in-memory MongoDB) |
| `npm run seed` | Idempotently seed NeetCode 150 & admin account |

## Deploying to Vercel + MongoDB Atlas

### 1. MongoDB Atlas Production Setup
1. Select or create your Atlas cluster (M0 free tier works cleanly) and note the database name (`dayflow`).
2. Create a dedicated **Database User** with `readWrite` permission scoped to the `dayflow` database only.
3. Configure **Network Access**:
   - **Security Note:** Vercel serverless functions use dynamic outbound IPs unless you use Vercel Static IPs / Atlas PrivateLink. Allowing `0.0.0.0/0` permits connections from any IP (still protected by username/password + TLS). Prefer static IPs or PrivateLink for strict production security, or use a strong random database password if allowing `0.0.0.0/0`.
4. Copy the connection string:
   - Use the **standard replica-set URI** (`mongodb://...`) if your network/ISP has SRV DNS resolution issues (as on some Windows setups), or `mongodb+srv://...` otherwise.
5. Run `npm run seed` **once** locally pointing at Atlas (or sign in once when the `users` collection is empty — the login endpoint only bootstraps when `User.estimatedDocumentCount() === 0`).

### 2. Vercel Deployment
1. Verify your repository is pushed to `https://github.com/HWKDS/DayFlow` (`main` branch).
2. Import the repository in **Vercel → Add New Project**.
3. Framework preset is automatically detected as **Next.js**.
4. In **Project Settings → Environment Variables**, add the 5 required variables (`MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) and any optional `NVIDIA_*` variables for Production (and Preview if desired).
5. Click **Deploy**.

### Production Security & Serverless Notes
- All cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production (`NODE_ENV === "production"`).
- **Rate Limiting:** `src/lib/rate-limit.ts` uses an in-memory sliding window per serverless instance (not globally shared across concurrent Vercel instances/regions). For distributed enforcement, swap in Upstash Redis or Vercel KV.
- **No Filesystem Persistence:** All application data is stored in MongoDB Atlas; no runtime writes occur on the local filesystem.
- **Code Visualizer Isolation:** User JavaScript never executes inside the Next.js server process. Execution runs strictly inside an opaque-origin browser iframe + Web Worker with network APIs disabled and enforced timeouts/step limits.
