# 265 — PWA trail recorder: keep the whole trail, and never drop points on a failed upload

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** review of Lovable responses, item 216 (data integrity), checked against the deployed
source on 2026-12-07.

`upload-diary-trail` **replaces** a session's trail: it deletes every `session_trails` row for the
session, then inserts what it was sent. That is right for the phone app, which always sends its
whole trail. The web recorder (`src/lib/useSessionTrailRecorder.ts`) does not:

1. **It sends only the points since its last upload, then empties its buffer.** It uploads on
   unmount and again at session end. If the active-session screen unmounts mid-session (the angler
   opens another page and comes back), the end-of-session upload replaces the trail with only the
   points recorded after the remount: the first part of the trip is deleted.
2. **A failed upload empties the buffer too.** `supabase.functions.invoke` does not throw on an HTTP
   error; it returns `{ error }`. The code only catches a throw, so on a 4xx/5xx it clears the buffer
   as if the upload had worked, and those points are gone.
3. **A page reload loses every point not yet uploaded.** The buffer is memory only, and a phone
   browser reloads a backgrounded tab freely.

One file: `src/lib/useSessionTrailRecorder.ts`. Do not change `upload-diary-trail` (the phone app
depends on its replace semantics), `ActiveSessionShell` beyond Task 3, or any other file.

## Task 1 — keep the whole trail, in storage, per session

Replace the in-memory buffer with a trail that lives in `localStorage` under one key per session,
so it survives an unmount and a reload:

```ts
// 265: the whole trail for the session, kept until the session's final upload succeeds.
// upload-diary-trail REPLACES the trail, so every upload must carry all of it.
const storageKey = (sid: string) => `trail:v1:${sid}`

function loadTrail(sid: string): BufferPoint[] {
  try {
    const raw = localStorage.getItem(storageKey(sid))
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr : []
  } catch { return [] }
}
function saveTrail(sid: string, pts: BufferPoint[]) {
  try { localStorage.setItem(storageKey(sid), JSON.stringify(pts)) }
  catch (e) { console.warn('[trail] could not save the trail locally:', e) }
}
```

- When `sessionId` is set (the existing effect), load `bufferRef.current = loadTrail(sessionId)` and
  set `lastKeptRef.current` to its last point (or `null`), **before** starting the watch.
- In the watch callback, after `bufferRef.current.push(candidate)`, call
  `saveTrail(sessionId, bufferRef.current)`. (5,000 points is about 600 KB, inside localStorage.)
- The `MAX_POINTS` cap and the 30 s / 5 m throttle stay as they are.

## Task 2 — upload everything, and keep it unless the final upload succeeded

Replace `flush` with:

```ts
  // 265: send the WHOLE trail every time (the function replaces it). Never empty the trail on an
  // upload; only the final upload, once it has succeeded, removes the local copy.
  const flush = useCallback(async (opts?: { final?: boolean }) => {
    const sid = sessionIdRef.current
    if (!sid) return
    const points = bufferRef.current.length ? bufferRef.current : loadTrail(sid)
    // Nothing captured here: send nothing, so a trail recorded elsewhere is not wiped.
    if (points.length === 0) return
    const { error } = await supabase.functions.invoke('upload-diary-trail', {
      body: { session_id: sid, points: points.slice(0, MAX_POINTS) },
    })
    if (error) {
      console.warn('[trail] upload failed; the trail is kept and goes with the next upload:', error)
      return
    }
    if (opts?.final) {
      try { localStorage.removeItem(storageKey(sid)) } catch { /* noop */ }
      bufferRef.current = []
      lastKeptRef.current = null
    }
  }, [])
```

- The unmount clean-up keeps calling `void flush()` (no `final`): it uploads everything so far and
  keeps the local copy, so the next upload after a remount still carries the early points.
- Update the `TrailRecorder` interface to `flush: (opts?: { final?: boolean }) => Promise<void>`.

## Task 3 — the end-of-session upload is the final one

In `src/components/diary/ActiveSessionShell.tsx`, the end-of-session call
(`await trailRecorder.flush()`, around line 150) becomes `await trailRecorder.flush({ final: true })`.
Change nothing else in that file.

## Task 4 — send trails left behind, then clear them

A `trail:v1:*` key for a session other than the current one means that session's final upload
never succeeded (for example, it ended offline). When the hook mounts, for each such key: upload
it exactly as `flush({ final: true })` does for that session id (whole trail; remove the key only
if the upload succeeded). If the upload fails, keep the key and try again on the next mount;
remove it without uploading only when its last point is more than 30 days old. Do this at most
once per mount, one key at a time, and never for the current session's key.

## Verify

1. Grep the deployed hook for `trail:v1:`, `final`, and `const { error } = await supabase.functions.invoke`.
2. In the browser (Lovable): start a session with location allowed, let it record a few points, go
   to another page and back, record a few more, end the session. `session_trails` for that session
   holds the points from **both** halves (count them; the first point's timestamp is from before
   the page change).
3. With the network offline, end a session: the console shows "upload failed; the trail is kept",
   and `localStorage` still holds `trail:v1:<id>`. Back online, start the next session: the
   leftover trail is uploaded whole (Task 4) and its key removed.
4. Reload the page mid-session: the points recorded before the reload are still in
   `trail:v1:<id>` and are uploaded at the end.

The phone app is unaffected: it never calls this hook, and the edge function is unchanged.

## Rollback

Revert `src/lib/useSessionTrailRecorder.ts` and the one line in `ActiveSessionShell.tsx` to their
previous versions. Stored `trail:v1:*` keys are harmless and are then never read.
