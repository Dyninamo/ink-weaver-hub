// Prompt 216 — capture a passive GPS trail during a live session.
// Throttle: keep a point only if ≥30s since last kept OR ≥5m moved.
// Prompt 265 — the whole trail is kept in localStorage per session and every upload
// carries all of it (`upload-diary-trail` REPLACES the session's trail). Only the
// final upload, once it has succeeded, removes the local copy.
import { useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

interface BufferPoint {
  timestamp: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
}

const MIN_INTERVAL_MS = 30_000;
const MIN_MOVE_M = 5;
const MAX_POINTS = 5000;
const LEFTOVER_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// 265: the whole trail for the session, kept until the session's final upload succeeds.
// upload-diary-trail REPLACES the trail, so every upload must carry all of it.
const STORAGE_PREFIX = "trail:v1:";
const storageKey = (sid: string) => `trail:v1:${sid}`;

function loadTrail(sid: string): BufferPoint[] {
  try {
    const raw = localStorage.getItem(storageKey(sid));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function saveTrail(sid: string, pts: BufferPoint[]) {
  try { localStorage.setItem(storageKey(sid), JSON.stringify(pts)); }
  catch (e) { console.warn("[trail] could not save the trail locally:", e); }
}

// 265 Task 4: a trail:v1:* key for another session means that session's final upload never
// succeeded. Send each one whole, one at a time; remove its key only once the upload succeeded.
// A trail that still cannot be sent is dropped only when its last point is over 30 days old.
async function sendLeftoverTrails(currentSid: () => string | null | undefined) {
  let keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
  } catch { return; }

  for (const key of keys) {
    const sid = key.slice(STORAGE_PREFIX.length);
    if (!sid || sid === currentSid()) continue; // never the current session's key
    const points = loadTrail(sid);
    if (points.length === 0) {
      // Nothing recorded under this key: nothing to send, so nothing to keep.
      try { localStorage.removeItem(key); } catch { /* noop */ }
      continue;
    }
    let failed = false;
    try {
      const { error } = await supabase.functions.invoke("upload-diary-trail", {
        body: { session_id: sid, points: points.slice(0, MAX_POINTS) },
      });
      failed = !!error;
      if (error) console.warn("[trail] leftover trail upload failed; kept for the next try:", sid, error);
    } catch (e) {
      failed = true;
      console.warn("[trail] leftover trail upload failed; kept for the next try:", sid, e);
    }
    if (!failed) {
      try { localStorage.removeItem(key); } catch { /* noop */ }
      continue;
    }
    const lastTs = Date.parse(points[points.length - 1]?.timestamp ?? "");
    if (Number.isFinite(lastTs) && Date.now() - lastTs > LEFTOVER_MAX_AGE_MS) {
      console.warn("[trail] dropping an unsent trail whose last point is over 30 days old:", sid);
      try { localStorage.removeItem(key); } catch { /* noop */ }
    }
  }
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface LastFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: string;
}

// 267 Task 3: a fix places an event only when it is recent and accurate enough.
export const LAST_FIX_MAX_AGE_MS = 2 * 60 * 1000;
export const LAST_FIX_MAX_ACCURACY_M = 50;

/** The point as a usable fix, or null when it is older than 2 minutes or worse than 50 m. */
export function usableFix(
  point: { latitude: number; longitude: number; accuracy: number | null; timestamp: string } | null,
  nowMs: number,
): LastFix | null {
  if (!point) return null;
  const ts = Date.parse(point.timestamp);
  if (!Number.isFinite(ts) || nowMs - ts > LAST_FIX_MAX_AGE_MS) return null;
  if (point.accuracy == null || !Number.isFinite(point.accuracy)) return null;
  if (point.accuracy > LAST_FIX_MAX_ACCURACY_M) return null;
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    accuracy: point.accuracy,
    timestamp: point.timestamp,
  };
}

/** The position columns of a session_events row for a fix; empty (columns stay NULL) without one. */
export function fixFields(fix: LastFix | null): {
  latitude?: number; longitude?: number; gps_accuracy?: number;
} {
  return fix
    ? { latitude: fix.latitude, longitude: fix.longitude, gps_accuracy: fix.accuracy }
    : {};
}

/** 282: fixFields plus how the position was set: a live fix is 'gps'. Empty without a fix. */
export function eventFixFields(fix: LastFix | null): {
  latitude?: number; longitude?: number; gps_accuracy?: number; position_source?: 'gps';
} {
  return fix ? { ...fixFields(fix), position_source: 'gps' } : {};
}

export interface TrailRecorder {
  flush: (opts?: { final?: boolean }) => Promise<void>;
  /** 267: the newest point the watch has seen (kept on the trail or not), if still usable. */
  lastFix: () => LastFix | null;
}

export function useSessionTrailRecorder(sessionId: string | null | undefined): TrailRecorder {
  const bufferRef = useRef<BufferPoint[]>([]);
  const lastKeptRef = useRef<BufferPoint | null>(null);
  // 267: newest point from the watch, before the trail's throttle. Not stored; one watch only.
  const lastSeenRef = useRef<BufferPoint | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string | null | undefined>(sessionId);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  // 265: send the WHOLE trail every time (the function replaces it). Never empty the trail on an
  // upload; only the final upload, once it has succeeded, removes the local copy.
  const flush = useCallback(async (opts?: { final?: boolean }) => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    const points = bufferRef.current.length ? bufferRef.current : loadTrail(sid);
    // Nothing captured here: send nothing, so a trail recorded elsewhere is not wiped.
    if (points.length === 0) return;
    const { error } = await supabase.functions.invoke("upload-diary-trail", {
      body: { session_id: sid, points: points.slice(0, MAX_POINTS) },
    });
    if (error) {
      console.warn("[trail] upload failed; the trail is kept and goes with the next upload:", error);
      return;
    }
    if (opts?.final) {
      try { localStorage.removeItem(storageKey(sid)); } catch { /* noop */ }
      // Only this session's memory copy: the hook may have moved on to another session meanwhile.
      if (sessionIdRef.current === sid) {
        bufferRef.current = [];
        lastKeptRef.current = null;
      }
    }
  }, []);

  // 265 Task 4: once per mount, send trails left behind by sessions whose final upload failed.
  useEffect(() => {
    void sendLeftoverTrails(() => sessionIdRef.current);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    // 265: pick the stored trail back up (after an unmount or a reload) before the watch starts.
    bufferRef.current = loadTrail(sessionId);
    lastKeptRef.current = bufferRef.current[bufferRef.current.length - 1] ?? null;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      console.info("[trail] geolocation unavailable; skipping trail capture");
      return;
    }

    let cancelled = false;
    let id: number | null = null;
    try {
      id = navigator.geolocation.watchPosition(
        (pos) => {
          if (cancelled) return;
          const { latitude, longitude, accuracy, altitude } = pos.coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
          const now = new Date(pos.timestamp || Date.now()).toISOString();
          const candidate: BufferPoint = {
            timestamp: now,
            latitude,
            longitude,
            accuracy: Number.isFinite(accuracy) ? accuracy : null,
            altitude: Number.isFinite(altitude as number) ? (altitude as number) : null,
          };
          lastSeenRef.current = candidate;
          const last = lastKeptRef.current;
          if (last) {
            const dt = Date.parse(candidate.timestamp) - Date.parse(last.timestamp);
            const dm = haversineM(last.latitude, last.longitude, candidate.latitude, candidate.longitude);
            if (dt < MIN_INTERVAL_MS && dm < MIN_MOVE_M) return;
          }
          if (bufferRef.current.length >= MAX_POINTS) return;
          bufferRef.current.push(candidate);
          saveTrail(sessionId, bufferRef.current);
          lastKeptRef.current = candidate;
        },
        (err) => {
          // PERMISSION_DENIED, POSITION_UNAVAILABLE, TIMEOUT — never block logging.
          console.info("[trail] geolocation watch error (non-fatal):", err?.message || err);
        },
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
      );
      watchIdRef.current = id;
    } catch (err) {
      console.warn("[trail] watchPosition threw:", err);
    }

    return () => {
      cancelled = true;
      lastSeenRef.current = null;
      if (watchIdRef.current != null && navigator.geolocation) {
        try {
          navigator.geolocation.clearWatch(watchIdRef.current);
        } catch { /* noop */ }
      }
      watchIdRef.current = null;
      // Best-effort upload on unmount (fire-and-forget). Not final: the local copy stays, so the
      // next upload after a remount still carries the early points. A thrown network error is
      // caught here; the trail is in storage either way.
      void flush().catch((e) => console.warn("[trail] upload failed; the trail is kept and goes with the next upload:", e));
    };
  }, [sessionId, flush]);

  const lastFix = useCallback(() => usableFix(lastSeenRef.current, Date.now()), []);

  return { flush, lastFix };
}
