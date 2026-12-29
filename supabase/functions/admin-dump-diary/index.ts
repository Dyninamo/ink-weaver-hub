// Dump of diary tables for master's scripts: the admin secret (X-Admin-Secret) only (306 S12;
// a signed-in admin is refused and uses admin-view-diary). Per prompt 228.
// Mirrors admin-dump-app-events. Required because prompt 227 locks the
// diary tables to owner-only, removing the anon read path master used.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";

const ALLOWED_TABLES = new Set([
  "fishing_sessions",
  "session_events",
  "session_trails", "fly_colour_requests",
  "diary_tombstones", // 272: deletes, so master's pull can apply them
  "test_fixtures", // 273: master's pull skips fixture users and venues from this list
  "user_preferences", // 277: master reads share_diary_for_advice (only that; see below)
  // 280: rod tree migration and pull
  "user_presets", "user_rod_setups", "angler_lines", "angler_rigs", "session_rods",
  // 285: passport catch returns, moved out of the diary tables
  "catch_returns", "catch_return_fish",
  // 293: who looked at whose diary (read-only record)
  "admin_access_log",
  // 296: master's pull of venue requests, and the aliases it published
  "venue_requests", "venue_aliases",
  // 297: master diffs provisional venues, which the anon key cannot see
  "venues_new",
  // 310: which accounts were deleted and which shared sessions master keeps (no user id)
  "account_deletions", "followed_waters",
]);

// 286: positions stored as `real` are printed by the API with 6 significant digits (about 11 m).
// Cast to float8 they come back in full; the cast field comes after `*` and replaces it.
// Only session_events has `real` position columns: fishing_sessions and session_trails
// positions are double precision already, so their `*` is complete.
// 296: tables whose key is not `id`.
const ORDER_KEYS: Record<string, string[]> = {
  followed_waters: ["user_id", "venue_id"],
  venue_requests: ["request_id"],
  venue_aliases: ["alias_norm", "venue_id"],
  venues_new: ["venue_id"],
  account_deletions: ["deleted_at", "deletion_id"],
};

const PRECISE_POSITIONS: Record<string, string> = {
  session_events: "*, latitude:latitude::float8, longitude:longitude::float8",
};

const MAX_LIMIT = 5000;
const DEFAULT_LIMIT = 1000;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  // 306 S12: the admin secret only. A signed-in admin reads diaries through admin-view-diary,
  // which is logged and needs two-step sign-in.
  if (auth.via !== "secret") {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try { body = await req.json(); } catch { body = {}; }
  }
  const param = (k: string): string | null => {
    const fromBody = body[k];
    if (typeof fromBody === "string" && fromBody.length > 0) return fromBody;
    return url.searchParams.get(k);
  };

  const table = param("table");
  if (!table || !ALLOWED_TABLES.has(table)) {
    return new Response(
      JSON.stringify({ error: `table must be one of: ${[...ALLOWED_TABLES].join(", ")}` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const rawLimit = param("limit");
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, parseInt(rawLimit ?? `${DEFAULT_LIMIT}`, 10) || DEFAULT_LIMIT),
  );
  const rawOffset = param("offset");
  const offset = Math.max(0, parseInt(rawOffset ?? "0", 10) || 0);

  const supabase = createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  );

  // 277: user_preferences has no id (its key is user_id), and master needs only the sharing
  // setting; units, species and retrieve preferences do not leave the database.
  let query = table === "user_preferences"
    ? supabase.from(table).select("user_id, share_diary_for_advice, updated_at").order("user_id", { ascending: true })
    : supabase.from(table).select(PRECISE_POSITIONS[table] ?? "*").order(ORDER_KEYS[table]?.[0] ?? "id", { ascending: true });
  // 296: the rest of a key that is not `id`, so paging is stable.
  for (const column of (ORDER_KEYS[table] ?? []).slice(1)) query = query.order(column, { ascending: true });
  if (table === "diary_tombstones") {
    // 272: (kind, id) is the key, and `since` limits the pull to newer deletes.
    query = query.order("kind", { ascending: true });
    const since = param("since");
    if (since) {
      if (Number.isNaN(Date.parse(since))) {
        return new Response(JSON.stringify({ error: "since must be a timestamp" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      query = query.gte("deleted_at", new Date(since).toISOString());
    }
  }
  if (table === "account_deletions") {
    // 310: the 120-day clean-up runs with every nightly pull, not only at the next deletion.
    const { error: cleanErr } = await supabase.rpc("account_deletions_cleanup");
    if (cleanErr) {
      console.error("account_deletions_cleanup failed:", cleanErr.message);
      return new Response(JSON.stringify({ error: "clean-up failed" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }
  const { data, error } = await query.range(offset, offset + limit - 1);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({
    table,
    limit,
    offset,
    rows: data ?? [],
  }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
