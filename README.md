# DAYFLOW

Personal daily productivity, **NeetCode 150** DSA preparation, and learning management system built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **MongoDB Atlas (Mongoose)**, and **Recharts**.

> **Central question:** *What do I need to complete today?*

## Features

- **Main Daily Dashboard (`/`)** — Unified checklist across DSA Practice, Courses & Learning, Personal Tasks, and Other Activities with live MongoDB counts, optimistic updates with automatic rollback, and a global **Quick Add** modal (`⌘K` / `Ctrl+K`).
- **NeetCode 150 DSA Engine (`/dsa`)** — Verified dataset of all **150 problems across 18 canonical topics** (`28 Easy / 101 Medium / 21 Hard`) with real LeetCode & NeetCode links, deterministic daily auto-scheduling (default 2/day), carryover preservation, Locked → Active → Completed topic progression, personal notes, time tracking, revision flags, reopen support, and a GitHub-style contribution heatmap.
- **Courses & Learning (`/courses`)** — Track Udemy, YouTube, Coursera, documentation, or custom courses with modules and individual lessons. Automatically updates module, course, and overall progress, and lets you push any lesson straight onto Today's Dashboard checklist.
- **Task Manager (`/tasks`)** — One-time and recurring tasks (daily, weekly with weekday selection, or custom interval) with independent historical occurrence records, priorities, categories, deadlines, pause/resume, archive/restore, and editing.
- **Calendar & History (`/calendar`)** — Interactive monthly calendar displaying DSA assignments, lessons, tasks, and overdue indicators, plus a dedicated History tab preserving recurring occurrence records and completed tasks.
- **Analytics (`/analytics`)** — Real database-backed Recharts visualizations: 7-day / 30-day activity breakdown, DSA topic & difficulty progress, course progress, task category distribution, completion rates, time recorded, and activity streak.
- **Settings (`/settings`)** — Configure daily DSA target, timezone (default `Asia/Kolkata`), theme (light/dark/system), auto-scheduling toggles, custom NeetCode topic order, task categories, JSON/CSV exports, and JSON DSA dataset import.
- **Private Security** — Single-owner login (no public registration), `bcryptjs` password hashing (cost 12), HTTP-only HS256 JWT session cookies (`jose`), Next.js middleware route protection, Zod validation on every endpoint, login rate limiting, and security headers.

## Tech Stack

- **Frontend:** Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI primitives, Lucide React, Recharts, `next-themes`, `sonner`
- **Backend:** Next.js Route Handlers, Node.js, TypeScript, Zod, modular service layer (`src/services/`)
- **Database:** MongoDB Atlas + Mongoose 8 (unique compound indexes for idempotent daily plans and recurring occurrences)
- **Testing:** Vitest + `mongodb-memory-server`
- **Deployment:** Vercel + MongoDB Atlas + GitHub

## Quick Start (Local Development)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env.local` and fill in your values:
   ```bash
   cp .env.example .env.local
   ```
   Required variables:
   - `MONGODB_URI` — Your MongoDB Atlas connection string (`mongodb+srv://...`)
   - `MONGODB_DB` — Database name (e.g. `dayflow`)
   - `AUTH_SECRET` — Random secret (min 32 chars): `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`
   - `ADMIN_EMAIL` — Your private login email
   - `ADMIN_PASSWORD` — Your private login password

3. **Seed NeetCode 150 & Admin user**
   ```bash
   npm run seed
   ```
   *(The login endpoint also safely seeds the admin user & NeetCode 150 dataset idempotently on first login.)*

4. **Start the dev server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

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

1. **MongoDB Atlas**
   - Create a free M0 cluster in MongoDB Atlas.
   - Create a database user with read/write access to your `dayflow` database.
   - Under **Network Access**, allow access from Vercel (`0.0.0.0/0` or Vercel static IPs).
   - Copy the `mongodb+srv://...` connection string.

2. **Vercel**
   - Push this repository to GitHub (`origin`).
   - Import the repo in Vercel.
   - Add all 5 environment variables from `.env.example` in **Project Settings → Environment Variables** (`MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
   - Deploy! Run `npm run seed` locally once pointing at Atlas (or simply sign in once on the deployed URL).

## NeetCode 150 Dataset

- Location: [`data/neetcode150.json`](data/neetcode150.json)
- Source: Normalized from `krmanik/Anki-NeetCode` (`neetcode-150-list.json`)
- Verified counts: **18 topics**, **150 unique problems** (`28 Easy`, `101 Medium`, `21 Hard`) with LeetCode URLs and NeetCode solution URLs.
- Additional/updated problems can be imported anytime via **Settings → Import DSA Problems (JSON)** or `POST /api/dsa/import`.

## Security Notes

- Never commit `.env` or `.env.local`.
- Public registration is intentionally disabled.
- All authenticated API routes validate both the signed HTTP-only cookie and the live user record in MongoDB.
- Daily plans (`{ userId, date }`) and recurring task occurrences (`{ userId, taskId, date }`) enforce uniqueness at the database index level.
