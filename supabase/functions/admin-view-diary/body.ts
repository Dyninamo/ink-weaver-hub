// Prompt 293 — the request body of admin-view-diary and the two-step check. No Deno or network use,
// so the project's tests import this file directly.
export const ACTIONS = ["list_anglers", "list_sessions", "open_session"] as const;
export type Action = (typeof ACTIONS)[number];
export const MAX_LIMIT = 500;

export type ViewBody =
  | { ok: true; action: "list_anglers"; limit: number }
  | { ok: true; action: "list_sessions"; angler_id: string; limit: number }
  | { ok: true; action: "open_session"; angler_id: string; session_id: string }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED: Record<Action, string[]> = {
  list_anglers: ["action", "limit"],
  list_sessions: ["action", "angler_id", "limit"],
  open_session: ["action", "angler_id", "session_id"],
};

/** Strict: any key the action does not take is refused. `limit` is capped at 500. */
export function parseViewBody(body: unknown): ViewBody {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.action !== "string" || !(ACTIONS as readonly string[]).includes(b.action)) {
    return { ok: false, error: `action must be one of: ${ACTIONS.join(", ")}` };
  }
  const action = b.action as Action;
  const extra = Object.keys(b).filter((k) => !ALLOWED[action].includes(k));
  if (extra.length > 0) return { ok: false, error: `unknown field(s): ${extra.join(", ")}` };

  let limit = MAX_LIMIT;
  if (b.limit !== undefined) {
    if (typeof b.limit !== "number" || !Number.isInteger(b.limit) || b.limit < 1) {
      return { ok: false, error: "limit must be a whole number of 1 or more" };
    }
    limit = Math.min(b.limit, MAX_LIMIT);
  }
  if (action === "list_anglers") return { ok: true, action, limit };

  if (typeof b.angler_id !== "string" || !UUID.test(b.angler_id)) {
    return { ok: false, error: "angler_id must be a uuid" };
  }
  if (action === "list_sessions") return { ok: true, action, angler_id: b.angler_id, limit };

  if (typeof b.session_id !== "string" || !UUID.test(b.session_id)) {
    return { ok: false, error: "session_id must be a uuid" };
  }
  return { ok: true, action, angler_id: b.angler_id, session_id: b.session_id };
}

/** The `aal` claim of an already verified access token; null when it cannot be read. */
export function tokenAal(authHeader: string | null | undefined): string | null {
  try {
    const token = (authHeader ?? "").replace(/^Bearer\s+/i, "");
    const part = token.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const aal = JSON.parse(json)?.aal;
    return typeof aal === "string" ? aal : null;
  } catch {
    return null;
  }
}
