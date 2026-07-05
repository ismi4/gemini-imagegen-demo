# ShotGrid — parallel AI shot generation (demo)

A minimal, working build of the core mechanic from the KEYO "shots" app brief:
**upload one photo of a character → get 9 shots from different camera angles,
generated in parallel → multi-select → download.**

This is a scoped demo built to prove the four hard requirements, not the full
product. Auth (Clerk), billing (Stripe), the polished angle prompts, and UI
mockups are intentionally out of scope — exactly as the brief splits ownership.

## The four hard requirements, and where each lives

| Requirement | Where it's implemented |
|---|---|
| **Parallel generation** (wait for slowest, not sum) | [`app/api/jobs/[id]/generate/route.ts`](app/api/jobs/[id]/generate/route.ts) — `Promise.allSettled` + `p-limit` concurrency cap |
| **Partial-failure handling** (1–2 fail, grid survives, retry just those) | [`lib/runShot.ts`](lib/runShot.ts) never throws; each shot persists its own status. Retry: [`app/api/shots/[id]/retry/route.ts`](app/api/shots/[id]/retry/route.ts) |
| **Persisted job state** (reload-safe) | [`lib/store.ts`](lib/store.ts) — one file per job/shot; grid reads entirely from `GET /api/jobs/[id]` |
| **One click = one charge** (no double-deduct) | [`lib/store.ts`](lib/store.ts) `createJob` — idempotency key is the job id, created with the `wx` (exclusive) flag; a duplicate submit hits `EEXIST` and charges nothing |

## The provider seam (the "swap for Nano Banana 2" story)

All real model calls live in one file: [`lib/gemini.ts`](lib/gemini.ts).
- Real vision call reads the photo → scene description.
- Real Gemini image gen: reference image + angle prompt → new image.
- With **no `GEMINI_API_KEY`**, it runs in **mock mode**: placeholder images,
  randomized latency (so you can watch the grid fill in out of order = proof of
  parallelism), and a simulated ~15% failure rate (so partial-failure + retry
  are visible without spending anything).

Shipping the real product changes only this file — point it at your exact
Nano Banana 2 model id and params. No route, store, or UI change.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY for real generation
npm run dev
```

Open http://localhost:3000. Without a key you'll see mock shots; with a key you
get real Gemini generations. Refresh the results page mid-generation — state is
preserved.

## Deploy to Vercel (persistence note)

The local JSON/file store is **for dev only** — Vercel's filesystem is
ephemeral, which would break the reload-safe requirement. For a live deploy,
swap [`lib/store.ts`](lib/store.ts) and [`lib/images.ts`](lib/images.ts) for a
Supabase-backed implementation with the same exported functions. The files map
1:1 to this schema:

```sql
create table jobs (
  id uuid primary key,               -- = idempotency key (single-charge guard)
  status text not null,
  source_image_url text not null,
  scene jsonb,
  created_at timestamptz default now()
);
create table shots (
  id text primary key,
  job_id uuid references jobs(id),
  angle_id text, angle_label text, angle_prompt text,
  status text not null,              -- pending | generating | done | error
  image_url text, error text
);
create table credits ( id int primary key default 1, balance int not null );
```

The single-charge guard becomes a unique-constraint insert; images go to
Supabase Storage. Everything else is unchanged. This matches the brief's stack
(Next.js 14 + Supabase) so it drops into the existing platform.
```
