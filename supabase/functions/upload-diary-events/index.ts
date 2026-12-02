// Prompt 246 — two-path gate (X-Admin-Secret, or any signed-in user with
// ownership + re-parenting checks). Prompt 249 — write only what was sent;
// name the rule a row broke.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { groupBySameKeys, chunk } from "../_shared/group_rows.ts";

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

      // Which of the given sessions does the caller own?
      const ownedBy = async (sessionIds: string[]): Promise<Set<string> | null> => {
        const owned = new Set<string>();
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
            if ((s as any).user_id === g.userId) owned.add((s as any).id);
          }
        }
        return owned;
      };

      // 3. Every target session must exist and belong to the caller.
      const sessionIds = [...new Set(rows.map((r) => r.session_id as string))];
      const owned = await ownedBy(sessionIds);
      if (!owned) return json({ error: "upload failed", inserted: 0, failed: events.length }, 500);
      if (sessionIds.some((id) => !owned.has(id))) {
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

    for (const group of groupBySameKeys(rows)) {
      const { error } = await supabaseAdmin
        .from("session_events")
        .upsert(group, { onConflict: "id" });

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
    }

    return json({ inserted: events.length, failed: 0 }, 200);
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("Unexpected error:", err);
    return json({ error: "upload failed" }, 500);
  }
});
