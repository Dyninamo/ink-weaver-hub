# 248 — Table `fly_colour_requests` + add it to `admin-dump-diary`

Anglers can now add a colour to a fly in the RN diary's fly picker (e.g. "fluoro
pink" on a Blob). The app keeps it on the phone and inserts one row here. Master
pulls the rows nightly, checks them, merges accepted colours into `flies.colours`
and pushes `flies` back through `admin-upsert`. **No PWA UI change.**

Apply after 246 and 247.

## 1. Migration: create the table

```sql
CREATE TABLE public.fly_colour_requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id    text NOT NULL UNIQUE,          -- client-generated, makes retries idempotent
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  fly_id        integer NOT NULL,
  pattern_name  text NOT NULL CHECK (char_length(pattern_name) <= 120),
  colour        text NOT NULL CHECK (char_length(colour) BETWEEN 2 AND 20),
  colour_raw    text CHECK (colour_raw IS NULL OR char_length(colour_raw) <= 40),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX fly_colour_requests_user_idx ON public.fly_colour_requests (user_id);

ALTER TABLE public.fly_colour_requests ENABLE ROW LEVEL SECURITY;

-- Signed-in users add only their own rows.
CREATE POLICY "fly_colour_requests insert own"
  ON public.fly_colour_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Signed-in users read only their own rows.
CREATE POLICY "fly_colour_requests select own"
  ON public.fly_colour_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid());
```

- **No** `anon` policies of any kind. **No** UPDATE or DELETE policies (rows are
  append-only; master does its own bookkeeping).
- Do **not** use `USING (true)` anywhere.
- Do **not** add a foreign key from `fly_id` to `flies(id)`: master validates it,
  and a fly merged away later must not make an old request fail to insert.

## 2. Edge function `admin-dump-diary`: extend the allowlist

In `supabase/functions/admin-dump-diary/index.ts`, add `fly_colour_requests` to
`ALLOWED_TABLES` (keep the existing three). Change nothing else: same
`requireAdmin` gate, same `Math.min(limit, 5000)` cap, same `ORDER BY id`.

## Verify (don't trust the apply log)
1. Pull `ink-weaver-hub`; grep `fly_colour_requests` in the migration and in
   `admin-dump-diary/index.ts`; confirm the other three tables are still allowed
   and `requireAdmin` is still the first thing the handler does.
2. `admin-dump-diary?table=fly_colour_requests` with no creds → **401**; with a
   bogus secret → **401**.
3. Anon PostgREST `GET /rest/v1/fly_colour_requests` → empty or 401, never rows.
   Anon `POST` → rejected.
4. Master: `python scripts/flies/merge_fly_colour_requests.py --dry-run` exits
   **0** (it exits 3 while this prompt is not deployed).

## Context
- App side: `FishingDiary/src/lib/flyMemory.ts` (`addColour`, `pushColourRequests`).
- Master side: `scripts/flies/merge_fly_colour_requests.py`, run nightly from
  `pipelines/daily_scheduled_run.bat`.
