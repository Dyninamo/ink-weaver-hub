// Prompt 246 — two-path gate (X-Admin-Secret, or any signed-in user with
// ownership + re-parenting checks). Prompt 249 — write only what was sent;
// name the rule a row broke. Prompt 272 — the last edit wins:
// diary_upload_events compares edited_at and writes in one statement, and
// skipped rows are reported, not failed.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { keptFromNotes } from "../_shared/event_notes.ts";
import { chunk } from "../_shared/group_rows.ts";

type GateOk =
  | { ok: true; via: "secret" }
  | { ok: true; via: "user"; userId: string };
type GateErr = { ok: false; status: number; error: string };

async function gate(req: Request): Promise<GateOk | GateErr> {
  // Admin-secret path
  const secret = req.headers.get("x-admin-secret");
  if (secret) {
    const expected = Deno.env.get("ADMIN_API_SECRET");
    if (!expected) return { ok: false, status: 401, error: "ADMIN_API_SECRET not configured" };
    if (secret !== expected) return { ok: false, status: 401, error: "Invalid admin secret" };
    return { ok: true, via: "secret" };
  }
  // User-JWT path — any authenticated user
  const auth = await requireUser(req, corsHeaders);
  if (auth.error) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true, via: "user", userId: auth.user.id };
}

const MAX_EVENTS = 2000;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const g = await gate(req);
  if (!g.ok) return json({ error: g.error }, g.status);

  try {
    const supabaseAdmin = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { events } = await req.json();

    if (!Array.isArray(events)) {
      return json({ error: "events must be an array" }, 400);
    }

    // A key the client did not send must not be in the row.
    let rows: Record<string, unknown>[] = events.map((event: any) => ({ ...event }));

    for (const row of rows) {
      if (row.event_type === "catch" && row.kept_released == null) {
        const kept = keptFromNotes(typeof row.notes === "string" ? row.notes : null);
        if (kept !== null) row.kept_released = kept;
      }
    }

    if (g.via === "user") {
      if (events.length < 1 || events.length > MAX_EVENTS) {
        return json({ error: `events must contain 1-${MAX_EVENTS} items` }, 400);
      }
      const isStr = (v: unknown) => typeof v === "string" && v.length > 0;
      if (!events.every((e: any) => e && typeof e === "object" && isStr(e.id) && isStr(e.session_id))) {
        return json({ error: "every event must have string id and session_id" }, 400);
      }

      rows = rows.map((row) => {
        const r = { ...row };
        // created_at has DEFAULT now(); a client must not set or move it.
        delete (r as Record<string, unknown>).created_at;
        return r;
      });

      // Which of the given sessions does the caller own, and which exist at all?
      const lookup = async (sessionIds: string[]): Promise<{ owned: Set<string>; exists: Set<string> } | null> => {
        const owned = new Set<string>();
        const exists = new Set<string>();
        for (const part of chunk(sessionIds, 200)) {
          const { data, error } = await supabaseAdmin
            .from("fishing_sessions")
            .select("id, user_id")
            .in("id", part);
          if (error) {
            console.error("Session ownership lookup error:", error);
            return null;
          }
          for (const s of data ?? []) {
            exists.add((s as any).id);
            if ((s as any).user_id === g.userId) owned.add((s as any).id);
          }
        }
        return { owned, exists };
      };
      const ownedBy = async (sessionIds: string[]) => (await lookup(sessionIds))?.owned ?? null;

      // 3. Every target session must belong to the caller. 272: a session the
      // caller deleted is let through, so its events come back as skipped
      // (`session_deleted`) instead of a 403 the phone would retry for ever.
      const sessionIds = [...new Set(rows.map((r) => r.session_id as string))];
      const found = await lookup(sessionIds);
      if (!found) return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
      const owned = found.owned;
      const notOwned = sessionIds.filter((id) => !owned.has(id));
      if (notOwned.some((id) => found.exists.has(id))) {
        return json({ error: "not your session" }, 403);
      }
      const deletedByCaller = new Set<string>();
      for (const part of chunk(notOwned, 200)) {
        const { data, error } = await supabaseAdmin
          .from("diary_tombstones")
          .select("id")
          .eq("kind", "session")
          .eq("user_id", g.userId)
          .in("id", part);
        if (error) {
          console.error("Tombstone lookup error:", error);
          return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
        }
        for (const t of data ?? []) deletedByCaller.add((t as any).id);
      }
      if (notOwned.some((id) => !deletedByCaller.has(id))) {
        return json({ error: "not your session" }, 403);
      }

      // 4. An existing event must not be re-parented away from another user's session.
      const foreignParents = new Set<string>();
      for (const part of chunk(rows.map((r) => r.id as string), 200)) {
        const { data: existing, error: lookupErr } = await supabaseAdmin
          .from("session_events")
          .select("id, session_id")
          .in("id", part);
        if (lookupErr) {
          console.error("Event lookup error:", lookupErr);
          return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
        }
        for (const e of existing ?? []) {
          const sid = (e as any).session_id as string | null;
          if (!sid) return json({ error: "not your session" }, 403);
          if (!owned.has(sid)) foreignParents.add(sid);
        }
      }
      if (foreignParents.size > 0) {
        const alsoOwned = await ownedBy([...foreignParents]);
        if (!alsoOwned) return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
        if ([...foreignParents].some((id) => !alsoOwned.has(id))) {
          return json({ error: "not your session" }, 403);
        }
      }
    }

    const { data: result, error } = await supabaseAdmin.rpc("diary_upload_events", { p_rows: rows });

    if (error) {
      console.error("Upsert error:", error);
      if (typeof error.code === "string" && error.code.startsWith("23")) {
        const m = /constraint "([^"]+)"/.exec(error.message ?? "");
        return json({
          error: `row rejected: ${m ? m[1] : error.code}`,
          code: error.code,
          inserted: 0,
          failed: events.length,
        }, 422);
      }
      return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
    }

    // A skipped row is not an error: the phone must not retry it.
    const r = (result ?? {}) as { written?: number; skipped?: unknown[] };
    return json({ inserted: r.written ?? 0, skipped: r.skipped ?? [], failed: 0 }, 200);
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("Unexpected error:", err);
    return json({ error: "upload failed" }, 500);
  }
});
