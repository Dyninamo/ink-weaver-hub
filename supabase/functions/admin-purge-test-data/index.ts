// Prompt 273 — delete one agent's test data. Admin only (194 pattern).
// Body: { "agent": "claude" | "lovable" | "sindri", "dry_run": true | false }; dry_run defaults to true.
// The users and venues come from public.test_fixtures for that agent, never from the request.
// Keeps the accounts, user_profiles, user_preferences, ai_usage_daily and the venues.
// 306: also clears the test users' angler_rigs, angler_lines and venue_outreach rows.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { orFilter, parsePurgeBody } from "./body.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const auth = await requireAdmin(req);
  if (!auth.ok) return json(auth.status, { error: auth.error });

  if (req.method !== "POST") return json(400, { error: "POST a JSON body" });
  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "body must be JSON" }); }
  const body = parsePurgeBody(raw);
  if (!body.ok) return json(400, { error: body.error });
  const { agent, dry_run } = body;

  const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
  const deleted: Record<string, number> = {};

  try {
    const { data: fx, error: fxErr } = await sb.from("test_fixtures").select("kind, id").eq("agent", agent);
    if (fxErr) throw new Error(`test_fixtures: ${fxErr.message}`);
    const users = (fx ?? []).filter((r) => r.kind === "user").map((r) => r.id as string);
    const venues = (fx ?? []).filter((r) => r.kind === "venue").map((r) => r.id as string);

    // Names and profile ids are looked up from the fixture ids only.
    let names: string[] = [];
    if (venues.length > 0) {
      const { data, error } = await sb.from("venues_new").select("name").in("venue_id", venues);
      if (error) throw new Error(`venues_new: ${error.message}`);
      names = (data ?? []).map((r) => r.name as string).filter(Boolean);
    }
    let profiles: string[] = [];
    if (users.length > 0) {
      const { data, error } = await sb.from("user_profiles").select("profile_id").in("id", users);
      if (error) throw new Error(`user_profiles: ${error.message}`);
      profiles = (data ?? []).map((r) => r.profile_id as string).filter(Boolean);
    }

    const sessionFilter = orFilter([["user_id", users], ["venue_id", venues], ["venue_name", names]]);
    const sessionIds: string[] = [];
    if (sessionFilter) {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("fishing_sessions").select("id").or(sessionFilter)
          .order("id").range(from, from + 999);
        if (error) throw new Error(`fishing_sessions: ${error.message}`);
        sessionIds.push(...(data ?? []).map((r) => r.id as string));
        if (!data || data.length < 1000) break;
      }
    }

    // deno-lint-ignore no-explicit-any
    const run = async (table: string, apply: (q: any) => any): Promise<number> => {
      const q = dry_run
        ? sb.from(table).select("*", { count: "exact", head: true })
        : sb.from(table).delete({ count: "exact" });
      const { count, error } = await apply(q);
      if (error) throw new Error(`${table}: ${error.message}`);
      return count ?? 0;
    };
    const byFilter = async (table: string, parts: Array<[string, string[]]>) => {
      const f = orFilter(parts);
      deleted[table] = f ? await run(table, (q) => q.or(f)) : 0;
    };

    // share_links: the fixture users' own links, then links to any purged session.
    let shareLinks = profiles.length > 0 ? await run("share_links", (q) => q.in("profile_id", profiles)) : 0;
    for (let i = 0; i < sessionIds.length; i += 100) {
      const chunk = sessionIds.slice(i, i + 100);
      // In a dry run a link can match both rules; leave the user's own links out of the second count.
      shareLinks += await run("share_links", (q) => {
        const base = q.in("session_id", chunk);
        return dry_run && profiles.length > 0
          ? base.or(`profile_id.is.null,profile_id.not.in.(${profiles.join(",")})`)
          : base;
      });
    }
    deleted.share_links = shareLinks;

    await byFilter("user_queries", [["user_id", users], ["venue_id", venues], ["venue_name", names]]);
    await byFilter("queries", [["user_id", users], ["venue", names]]);
    await byFilter("session_summaries", [["user_id", users], ["venue_id", venues]]);
    await byFilter("angler_venue_stats", [["user_id", users], ["venue_id", venues]]);
    await byFilter("user_venue_history", [["user_id", users], ["venue_id", venues]]);
    await byFilter("user_venue_favourites", [["user_id", users], ["venue_id", venues]]);
    // 296: provisional venues asked for only by these test users go with their requests.
    let provisionalOnlyTheirs: string[] = [];
    if (users.length > 0) {
      const { data: mine, error: mineErr } = await sb.from("venue_requests")
        .select("provisional_venue_id").in("user_id", users).not("provisional_venue_id", "is", null);
      if (mineErr) throw new Error(`venue_requests: ${mineErr.message}`);
      const ids = [...new Set((mine ?? []).map((r) => r.provisional_venue_id as string))];
      if (ids.length > 0) {
        const { data: all, error: allErr } = await sb.from("venue_requests")
          .select("provisional_venue_id, user_id").in("provisional_venue_id", ids);
        if (allErr) throw new Error(`venue_requests: ${allErr.message}`);
        const shared = new Set((all ?? []).filter((r) => !users.includes(r.user_id as string))
          .map((r) => r.provisional_venue_id as string));
        provisionalOnlyTheirs = ids.filter((id) => !shared.has(id));
      }
    }
    await byFilter("venue_requests", [["user_id", users]]); // 295
    // 306: what a test login makes outside a session. Rigs before their lines.
    await byFilter("angler_rigs", [["user_id", users]]);
    await byFilter("angler_lines", [["user_id", users]]);
    await byFilter("venue_outreach", [["user_id", users]]);
    // Last: events, rods, trail, weather log and any remaining summary go with the session.
    await byFilter("fishing_sessions", [["user_id", users], ["venue_id", venues], ["venue_name", names]]);
    // 296: only venues that are still provisional and were made by a request (UR-).
    deleted.venues_new = provisionalOnlyTheirs.length > 0
      ? await run("venues_new", (q) => q.in("venue_id", provisionalOnlyTheirs).eq("lifecycle", "provisional").like("venue_id", "UR-%"))
      : 0;

    return json(200, { agent, dry_run, deleted });
  } catch (e) {
    console.error("[admin-purge-test-data]", e);
    return json(500, { error: e instanceof Error ? e.message : String(e), agent, dry_run, deleted });
  }
});
