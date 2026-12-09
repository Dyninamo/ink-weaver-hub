// Prompt 293 — an admin reads any angler's diary, read-only, and every look is logged.
// Why not RLS: widening the owner-only diary policies would let an admin read every diary through
// every screen and REST call with nothing recording it. This function is the only way in: it reads
// with the service role, writes one admin_access_log row per successful call BEFORE returning (no
// row, no data), and never writes a diary table, triggers a recompute or touches share_links.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { parseViewBody, tokenAal } from "./body.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const PAGE = 1000;
const MAX_PAGES = 20;

// deno-lint-ignore no-explicit-any
async function readAll(build: (from: number, to: number) => any): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const rows: any[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await build(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    // ── Auth, before any logic ──────────────────────────────────────────
    // A shared secret is not a person: master already has the data.
    if (req.headers.get("x-admin-secret")) return json({ error: "sign in as an admin; the admin secret is not accepted here" }, 403);
    const auth = await requireAdmin(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    if (auth.via !== "user" || !auth.user) return json({ error: "sign in as an admin" }, 403);
    // The token was verified by requireAdmin (auth.getUser), so its claims can be read.
    if (tokenAal(req.headers.get("Authorization")) !== "aal2") return json({ error: "two-step sign-in required" }, 403);

    // ── Body ────────────────────────────────────────────────────────────
    const body = parseViewBody(await req.json().catch(() => null));
    if (!body.ok) return json({ error: body.error }, 400);

    const db = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    const log = async (angler_id: string, session_id: string | null) => {
      const { error } = await db.from("admin_access_log").insert({
        admin_email: auth.user!.email.toLowerCase(), angler_id, session_id, action: body.action,
      });
      if (error) console.error("admin_access_log insert failed:", error.message);
      return !error;
    };
    const NOT_LOGGED = { error: "this look could not be logged, so nothing is shown" };

    if (body.action === "list_anglers") {
      const sessions = await readAll((from, to) =>
        db.from("fishing_sessions").select("user_id, session_date").not("user_id", "is", null)
          .order("id").range(from, to));
      const by = new Map<string, { session_count: number; last_session_date: string | null }>();
      for (const s of sessions) {
        const a = by.get(s.user_id) ?? { session_count: 0, last_session_date: null };
        a.session_count++;
        if (s.session_date && (!a.last_session_date || s.session_date > a.last_session_date)) a.last_session_date = s.session_date;
        by.set(s.user_id, a);
      }
      const ids = [...by.keys()];
      const [profiles, fixtures] = await Promise.all([
        ids.length ? db.from("user_profiles").select("id, display_name").in("id", ids) : Promise.resolve({ data: [], error: null }),
        db.from("test_fixtures").select("id").eq("kind", "user"),
      ]);
      if (profiles.error) throw new Error(profiles.error.message);
      if (fixtures.error) throw new Error(fixtures.error.message);
      const names = new Map((profiles.data ?? []).map((p: { id: string; display_name: string | null }) => [p.id, p.display_name]));
      const tests = new Set((fixtures.data ?? []).map((f: { id: string }) => f.id));
      const anglers = ids
        .map((id) => ({ id, display_name: names.get(id) ?? null, ...by.get(id)!, is_test_login: tests.has(id) }))
        .sort((a, b) => (b.last_session_date ?? "").localeCompare(a.last_session_date ?? ""))
        .slice(0, body.limit);
      if (!(await log(auth.user.id, null))) return json(NOT_LOGGED, 500);
      return json({ anglers });
    }

    if (body.action === "list_sessions") {
      const [{ data: profile }, { data: sessions, error }] = await Promise.all([
        db.from("user_profiles").select("display_name").eq("id", body.angler_id).maybeSingle(),
        db.from("fishing_sessions")
          .select("id, venue_name, venue_id, venue_type, session_date, start_time, end_time, is_active")
          .eq("user_id", body.angler_id)
          .order("start_time", { ascending: false, nullsFirst: false })
          .limit(body.limit),
      ]);
      if (error) throw new Error(error.message);
      const sessionIds = (sessions ?? []).map((s: { id: string }) => s.id);
      const counts = new Map<string, number>();
      for (let i = 0; i < sessionIds.length; i += 100) {
        const part = sessionIds.slice(i, i + 100);
        const catches = await readAll((from, to) =>
          db.from("session_events").select("session_id, quantity").eq("event_type", "catch")
            .in("session_id", part).order("id").range(from, to));
        for (const c of catches) counts.set(c.session_id, (counts.get(c.session_id) ?? 0) + (c.quantity ?? 1));
      }
      if (!(await log(body.angler_id, null))) return json(NOT_LOGGED, 500);
      return json({
        angler: { id: body.angler_id, display_name: profile?.display_name ?? null },
        // deno-lint-ignore no-explicit-any
        sessions: (sessions ?? []).map((s: any) => ({ ...s, catch_count: counts.get(s.id) ?? 0 })),
      });
    }

    // open_session: the session must belong to that angler, else 404 and no log row.
    const { data: session, error: sErr } = await db.from("fishing_sessions").select("*")
      .eq("id", body.session_id).eq("user_id", body.angler_id).maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!session) return json({ error: "session not found for this angler" }, 404);

    const [profile, events, rods, trail, weather, summary] = await Promise.all([
      db.from("user_profiles").select("display_name").eq("id", body.angler_id).maybeSingle(),
      readAll((from, to) =>
        db.from("session_events").select("*").eq("session_id", body.session_id)
          .order("event_time", { ascending: true, nullsFirst: false }).order("sort_order").order("id").range(from, to)),
      db.from("session_rods").select("*").eq("session_id", body.session_id).order("rod_index"),
      readAll((from, to) =>
        db.from("session_trails").select("timestamp, latitude, longitude, accuracy").eq("session_id", body.session_id)
          .order("sort_order").order("id").range(from, to)),
      db.from("session_weather_log").select("*").eq("session_id", body.session_id).order("sort_order"),
      db.from("session_summaries").select("*").eq("session_id", body.session_id).maybeSingle(),
    ]);
    for (const r of [rods, weather, summary]) if (r.error) throw new Error(r.error.message);

    if (!(await log(body.angler_id, body.session_id))) return json(NOT_LOGGED, 500);
    return json({
      angler: { id: body.angler_id, display_name: profile.data?.display_name ?? null },
      session, events, rods: rods.data ?? [], trail, weather: weather.data ?? [], summary: summary.data ?? null,
    });
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("admin-view-diary error:", err);
    return json({ error: "could not read the diary" }, 500);
  }
});
