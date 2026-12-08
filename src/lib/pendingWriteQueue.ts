// Prompt 235 Part B — durable queue for in-session event writes that failed
// while offline (or with a transient network error). Backed by localStorage
// (small payloads, persists across reloads, no extra dep). Idempotency is
// enforced server-side via the `client_event_id` UUID + unique index added
// in the same migration.
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const KEY = "diary.pending_events.v1";
const MAX_ATTEMPTS = 5;

export interface PendingEvent {
  client_event_id: string;
  session_id: string;
  payload: Record<string, unknown>;
  queued_at: string;        // ISO
  edited_at?: string;       // ISO — 272: when the user made the write
  attempts: number;
  last_error?: string | null;
  failed?: boolean;         // non-retryable; kept for inspection, skipped on flush
}

function read(): PendingEvent[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function write(items: PendingEvent[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* quota */ }
}

export function listPending(sessionId?: string): PendingEvent[] {
  const all = read();
  return sessionId ? all.filter((p) => p.session_id === sessionId) : all;
}

export function pendingCount(sessionId?: string): number {
  return listPending(sessionId).filter((p) => !p.failed).length;
}

/**
 * 272: a queued write is sent with the time the user made it, so that it is
 * compared as that edit and not as one made when the connection came back.
 */
export function payloadToSend(item: Pick<PendingEvent, "payload" | "queued_at" | "edited_at">): Record<string, unknown> {
  return { ...item.payload, edited_at: item.edited_at ?? item.queued_at };
}

export function enqueue(p: Omit<PendingEvent, "queued_at" | "attempts">) {
  const items = read();
  // Dedupe by client_event_id.
  if (items.some((it) => it.client_event_id === p.client_event_id)) return;
  const now = new Date().toISOString();
  items.push({ ...p, queued_at: now, edited_at: p.edited_at ?? now, attempts: 0 });
  write(items);
  notify();
}

export function remove(client_event_id: string) {
  write(read().filter((it) => it.client_event_id !== client_event_id));
  notify();
}

const LISTENERS = new Set<() => void>();
export function onChange(cb: () => void): () => void {
  LISTENERS.add(cb);
  return () => { LISTENERS.delete(cb); };
}
function notify() { LISTENERS.forEach((l) => { try { l(); } catch {} }); }

let flushing = false;
export async function flushQueue(): Promise<{ ok: number; failed: number }> {
  if (flushing) return { ok: 0, failed: 0 };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: 0, failed: 0 };
  }
  flushing = true;
  let ok = 0;
  let failed = 0;
  try {
    const items = read().filter((it) => !it.failed);
    for (const item of items) {
      try {
        // Upsert on client_event_id so a partial-success retry can't duplicate.
        const { error } = await supabase
          .from("session_events")
          .upsert(payloadToSend(item) as any, { onConflict: "client_event_id" });
        if (error) throw error;
        remove(item.client_event_id);
        ok += 1;
      } catch (err: any) {
        const msg = err?.message ?? String(err);
        item.attempts += 1;
        item.last_error = msg;

        const isNetwork = /Failed to fetch|NetworkError|ERR_/i.test(msg);
        // PostgREST returns code strings like 42P10, 23505, 23514, PGRST… for
        // non-retryable schema/constraint/validation failures.
        const code = err?.code ?? "";
        const isClientError =
          /^(4\d{2}|22|23|42|PGRST)/.test(String(code)) ||
          /duplicate key|violates|constraint|invalid input|no unique or exclusion/i.test(msg);

        if (!isNetwork && (isClientError || item.attempts >= MAX_ATTEMPTS)) {
          item.failed = true;
          try {
            toast.error("Couldn't sync a queued event", {
              description: msg.slice(0, 160),
            });
          } catch {}
        }

        // Persist updated attempts/last_error/failed.
        write(read().map((it) => it.client_event_id === item.client_event_id ? item : it));
        failed += 1;

        // Stop flushing on network failure — likely all will fail. Continue
        // past client errors so one bad item can't wedge the rest.
        if (isNetwork) break;
      }
    }
  } finally {
    flushing = false;
  }
  return { ok, failed };
}

export function clearFailed() {
  write(read().filter((it) => !it.failed));
}

// One-shot listener install — called from app shell.
let installed = false;
export function installAutoFlush() {
  if (installed) return;
  installed = true;
  if (typeof window === "undefined") return;
  const trigger = () => { void flushQueue(); };
  window.addEventListener("online", trigger);
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") trigger();
  });
}
