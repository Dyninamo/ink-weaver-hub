// Prompt 246 — two-path gate (X-Admin-Secret, or any signed-in user with
// ownership checks). Prompt 249 — write only what was sent; name the rule a
// row broke. Prompt 272 — the last edit wins: diary_upload_sessions compares
// edited_at and writes in one statement, and skipped rows are reported, not failed.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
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

const MAX_SESSIONS = 50;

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

    const { sessions } = await req.json();

    if (!Array.isArray(sessions)) {
      return json({ error: "sessions must be an array" }, 400);
    }

    // A key the client did not send must not be in the row.
    let rows: Record<string, unknown>[] = sessions.map((session: any) => ({ ...session }));

    if (g.via === "user") {
      if (sessions.length < 1 || sessions.length > MAX_SESSIONS) {
        return json({ error: `sessions must contain 1-${MAX_SESSIONS} items` }, 400);
      }
      if (!sessions.every((s: any) => s && typeof s === "object" && typeof s.id === "string" && s.id.length > 0)) {
        return json({ error: "every session must have a string id" }, 400);
      }

      rows = rows.map((row) => {
        const r = { ...row, user_id: g.userId };
        // created_at has DEFAULT now(); a client must not set or move it.
        delete (r as Record<string, unknown>).created_at;
        return r;
      });

      const ids = rows.map((r) => r.id as string);
      for (const part of chunk(ids, 200)) {
        const { data: existing, error: lookupErr } = await supabaseAdmin
          .from("fishing_sessions")
          .select("id, user_id")
          .in("id", part);
        if (lookupErr) {
          console.error("Ownership lookup error:", lookupErr);
          return json({ error: "upload failed", inserted: 0, failed: sessions.length }, 500);
        }
        if ((existing ?? []).some((e: any) => e.user_id !== g.userId)) {
          return json({ error: "not your session" }, 403);
        }
      }
    }

    const { data: result, error } = await supabaseAdmin.rpc("diary_upload_sessions", {
      p_rows: rows,
      p_user: g.via === "user" ? g.userId : null,
    });

    if (error) {
      console.error("Upsert error:", error);
      if (typeof error.code === "string" && error.code.startsWith("23")) {
        const m = /constraint "([^"]+)"/.exec(error.message ?? "");
        return json({
          error: `row rejected: ${m ? m[1] : error.code}`,
          code: error.code,
          inserted: 0,
          failed: sessions.length,
        }, 422);
      }
      return json({ error: "upload failed", inserted: 0, failed: sessions.length }, 500);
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
