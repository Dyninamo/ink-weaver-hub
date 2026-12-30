// Prompt 229: admin-gated upsert path for master writers.
// Mirrors admin-dump-diary (228) for auth/shape but performs writes via service_role.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import {
  FIXTURES_TABLE, FIXTURES_CONFLICT, checkFixtureRows, checkFixtureDeleteIds, checkFixtureDeleteTargets,
} from "./fixtures_guard.ts";

import { TEST_INPUTS_TABLE, checkTestInputRows } from './test_inputs_guard.ts';

const ALLOWED_TABLES = new Set<string>([
  "venues_new",
  "reports_enriched",
  "reports_raw",
  "flies",
  "fly_water_types",
  "fly_water_type_monthly",
  "report_seasonal_fly_rankings",
  "report_condition_fly_rankings",
  "stillwater_condition_modifiers",
  "river_condition_modifiers",
  "river_seasonal_baselines",
  "stocking_records",
  "venue_clubs",
  "method_canonical",
  "method_aliases",
  "weather_youtube",
  "fly_monthly_availability",
  "fly_species_link",
  "fly_thumbnails",
  "pattern_fly_conditions",
  "wt_monthly_fly_advice",
  "venue_slices_cache",
  "venue_slices",
  "station_registry",
  "venue_station_map",
  // 301: weather_daily, fly_suitability_truth and youtube_atoms moved to the retired schema.
  // 291: test VENUE marks only; see fixtures_guard.ts.
  "test_fixtures",
  "advice_test_inputs",
]);

const MAX_ROWS = 1000;
const MAX_IDS = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_RE = /^[1-9][0-9]{0,18}$/;

function jsonResp(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return jsonResp({ error: auth.error }, auth.status);
  }

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return jsonResp({ error: "Invalid JSON body" }, 400);
    }

    const { table, rows, on_conflict, delete_where_not_null, delete_ids } = body ?? {};

    if (typeof table !== "string" || !table) {
      return jsonResp({ error: "table (string) required" }, 400);
    }
    if (!ALLOWED_TABLES.has(table)) {
      return jsonResp({ error: `unknown table '${table}' (not in allowlist)` }, 400);
    }
    const hasDeleteIds = delete_ids !== undefined;
    const isTestInputs = table === TEST_INPUTS_TABLE;
    if (isTestInputs && (delete_ids !== undefined || delete_where_not_null !== undefined)) {
      return jsonResp({ error: "advice_test_inputs: deletes are not allowed; upsert active=false" }, 400);
    }
    if (isTestInputs && on_conflict !== undefined && on_conflict !== "user_id") {
      return jsonResp({ error: "advice_test_inputs: on_conflict must be user_id" }, 400);
    }
    const isFixtures = table === FIXTURES_TABLE;
    if (isFixtures && delete_where_not_null !== undefined) {
      return jsonResp({ error: "test_fixtures: delete_where_not_null is not allowed" }, 400);
    }
    let deleteIdList: Array<string | number> = [];
    if (hasDeleteIds && delete_where_not_null !== undefined) {
      return jsonResp({ error: "delete_ids and delete_where_not_null are mutually exclusive" }, 400);
    }
    const hasRows = rows !== undefined && rows !== null;
    if (!hasRows && !hasDeleteIds && delete_where_not_null === undefined) {
      return jsonResp({ error: "rows must be a non-empty array" }, 400);
    }
    if (hasRows) {
      if (!Array.isArray(rows) || rows.length === 0) {
        return jsonResp({ error: "rows must be a non-empty array" }, 400);
      }
      if (rows.length > MAX_ROWS) {
        return jsonResp({ error: `rows exceeds MAX_ROWS (${MAX_ROWS})` }, 400);
      }
      if (isFixtures) {
        const g = checkFixtureRows(rows);
        if (!g.ok) return jsonResp({ error: g.error }, 400);
      }
    }
    if (hasDeleteIds) {
      if (!Array.isArray(delete_ids) || delete_ids.length === 0) {
        return jsonResp({ error: "delete_ids must be a non-empty array" }, 400);
      }
      if (delete_ids.length > MAX_IDS) {
        return jsonResp({ error: `delete_ids exceeds MAX_IDS (${MAX_IDS})` }, 400);
      }
      if (isFixtures) {
        const g = checkFixtureDeleteIds(delete_ids);
        if (!g.ok) return jsonResp({ error: g.error }, 400);
      }
      const allUuid = !isFixtures && delete_ids.every(
        (v: unknown) => typeof v === "string" && UUID_RE.test(v),
      );
      const allInt = !isFixtures && delete_ids.every(
        (v: unknown) =>
          (typeof v === "number" && Number.isSafeInteger(v) && v > 0) ||
          (typeof v === "string" && INT_RE.test(v)),
      );
      if (!isFixtures && !allUuid && !allInt) {
        return jsonResp(
          {
            error:
              "delete_ids must be all UUID strings or all positive integers, not a mix",
          },
          400,
        );
      }
      deleteIdList = allUuid || isFixtures
        ? (delete_ids as string[])
        : (delete_ids as Array<string | number>).map((v) => Number(v));
    }
    if (on_conflict !== undefined && typeof on_conflict !== "string") {
      return jsonResp({ error: "on_conflict must be a string if provided" }, 400);
    }
    if (delete_where_not_null !== undefined) {
      if (typeof delete_where_not_null !== "string" || !/^[a-z_][a-z0-9_]*$/i.test(delete_where_not_null)) {
        return jsonResp({ error: "delete_where_not_null must be a plain column identifier" }, 400);
      }
    }

    const supabaseAdmin = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    if (isTestInputs && hasRows) {
      const guard = await checkTestInputRows(supabaseAdmin, rows);
      if (!guard.ok) return jsonResp({ error: guard.error }, 400);
    }

    let deleted: number | null = null;
    if (delete_where_not_null) {
      const { error: delError, count: delCount } = await supabaseAdmin
        .from(table)
        .delete({ count: "exact" })
        .not(delete_where_not_null, "is", null);
      if (delError) {
        console.error(`[admin-upsert] ${table} delete error:`, delError);
        const status = /permission|denied|violat/i.test(delError.message) ? 400 : 500;
        return jsonResp({ error: delError.message, table, deleted: 0, upserted: 0 }, status);
      }
      deleted = delCount ?? 0;
    }

    if (hasDeleteIds && isFixtures) {
      // 291: look first, refuse the whole call if any named row is not a venue, then delete venues only.
      const { data: found, error: findError } = await supabaseAdmin
        .from(table).select("kind, id").in("id", deleteIdList);
      if (findError) return jsonResp({ error: findError.message, table, deleted: 0, upserted: 0 }, 500);
      const g = checkFixtureDeleteTargets((found ?? []) as Array<{ kind: string; id: string }>);
      if (!g.ok) return jsonResp({ error: g.error, table, deleted: 0, upserted: 0 }, 400);
      const { error: delError, count: delCount } = await supabaseAdmin
        .from(table).delete({ count: "exact" }).eq("kind", "venue").in("id", deleteIdList);
      if (delError) return jsonResp({ error: delError.message, table, deleted: 0, upserted: 0 }, 500);
      deleted = delCount ?? 0;
    } else if (hasDeleteIds) {
      const { error: delError, count: delCount } = await supabaseAdmin
        .from(table)
        .delete({ count: "exact" })
        .in("id", deleteIdList);
      if (delError) {
        console.error(`[admin-upsert] ${table} delete_ids error:`, delError);
        const status = /permission|denied|violat/i.test(delError.message) ? 400 : 500;
        return jsonResp({ error: delError.message, table, deleted: 0, upserted: 0 }, status);
      }
      deleted = delCount ?? 0;
    }

    if (!hasRows) {
      return jsonResp({ table, deleted, upserted: 0 }, 200);
    }


    const query = supabaseAdmin.from(table).upsert(
      rows,
      isTestInputs ? { onConflict: "user_id" } : isFixtures ? { onConflict: FIXTURES_CONFLICT } : on_conflict ? { onConflict: on_conflict } : undefined,
    );
    const { error } = await query;

    if (error) {
      console.error(`[admin-upsert] ${table} error:`, error);
      const status = /permission|denied|violat/i.test(error.message) ? 400 : 500;
      return jsonResp({ error: error.message, table, deleted, upserted: 0 }, status);
    }

    return jsonResp({ table, deleted, upserted: rows.length }, 200);

  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("[admin-upsert] unexpected:", err);
    return jsonResp({ error: String(err) }, 500);
  }
});
