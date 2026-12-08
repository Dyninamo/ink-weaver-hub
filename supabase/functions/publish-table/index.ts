// Admin-gated publishing of one table from master. Per prompt 252.
// Rows are staged under a run id, then applied by sync_finish in one
// transaction; the target table is untouched until then.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 1000;

const Table = z.string().regex(/^[a-z_][a-z0-9_]*$/);
const RunId = z.string().uuid();
const RowObject = z.record(z.unknown());
const VenueId = z.string().min(1).max(120);

// 280: one user's proposed rod set-up tree (lines, rigs, old-set-up map).
const Uuid = z.string().uuid();
const RodTree = z.object({
  lines: z.array(z.object({
    id: Uuid,
    rod_weight: z.number().int().min(0).max(15).nullable(),
    rod_length_ft: z.number().min(4).max(20).nullable(),
    line_profile: z.string().min(1).max(80).nullable(),
    name: z.string().min(1).max(80),
  })).max(500),
  rigs: z.array(z.object({
    id: Uuid,
    line_id: Uuid,
    name: z.string().min(1).max(80),
    leader_id: z.number().int().nullable(),
    leader_material: z.enum(["nylon", "copolymer", "mono", "fluoro", "furled"]).nullable(),
    leader_length_ft: z.number().min(0).max(40).nullable(),
    leader_strength_lb: z.number().min(0).max(40).nullable(),
    fly_count: z.number().int().min(1).max(6),
    style: z.string().min(1).max(40).nullable(),
    last_flies: z.record(z.unknown()).nullable(),
    last_flies_at: z.string().datetime({ offset: true }).nullable(),
    last_used_at: z.string().datetime({ offset: true }).nullable(),
  })).max(2000),
  map: z.array(z.object({
    old_table: z.enum(["user_presets", "user_rod_setups"]),
    old_id: Uuid,
    rig_id: Uuid,
  })).max(5000),
});

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("register"),
    table: Table,
    key: z.array(z.string().min(1)).min(1),
    mode: z.enum(["sweep", "tombstone"]),
    allow_delete: z.boolean(),
    scope: RowObject.nullable(),
  }),
  z.object({ action: z.literal("begin"), table: Table }),
  z.object({
    action: z.literal("stage"),
    run_id: RunId,
    op: z.enum(["upsert", "delete"]),
    rows: z.array(RowObject).min(1).max(MAX_ROWS),
  }),
  z.object({
    action: z.literal("finish"),
    run_id: RunId,
    expected: z.number().int().min(0),
    allow_mass_delete: z.boolean().default(false),
  }),
  z.object({ action: z.literal("status"), table: Table }),
  z.object({
    action: z.literal("merge_venue"),
    from_venue_id: VenueId,
    to_venue_id: VenueId,
    dry_run: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("retire_venue"),
    venue_id: VenueId,
    dry_run: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("apply_rod_tree"),
    user_id: Uuid,
    tree: RodTree,
    dry_run: z.boolean().default(true),
  }),
]);

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) return json(auth.status, { error: auth.error });

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json(413, { error: "request body exceeds 8 MB" });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch (e) {
    console.warn("publish-table: body is not JSON", e instanceof Error ? e.message : e);
    return json(400, { error: "body must be JSON { action, ... }" });
  }

  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".") || "action";
    return json(400, { error: `bad field ${field}: ${issue?.message ?? "invalid"}` });
  }
  const body = parsed.data;

  try {
    const supabase = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    );

    switch (body.action) {
      case "register": {
        const { error } = await supabase.rpc("sync_register", {
          p_table: body.table,
          p_key: body.key,
          p_mode: body.mode,
          p_allow_delete: body.allow_delete,
          p_scope: body.scope,
        });
        if (error) return json(422, { error: error.message });
        return json(200, { registered: body.table });
      }
      case "begin": {
        const { data, error } = await supabase.rpc("sync_begin", { p_table: body.table });
        if (error) return json(422, { error: error.message });
        return json(200, { run_id: data });
      }
      case "stage": {
        const { data, error } = await supabase.rpc("sync_stage", {
          p_run: body.run_id,
          p_op: body.op,
          p_rows: body.rows,
        });
        if (error) return json(422, { error: error.message });
        return json(200, { staged: data });
      }
      case "finish": {
        const { data, error } = await supabase.rpc("sync_finish", {
          p_run: body.run_id,
          p_expected: body.expected,
          p_allow_mass_delete: body.allow_mass_delete,
        });
        if (error) return json(422, { error: error.message });
        // {"status":"aborted",...} is a normal answer: master reads the reason.
        return json(200, data);
      }
      case "status": {
        const { data, error } = await supabase
          .from("sync_runs")
          .select("*")
          .eq("table_name", body.table)
          .order("started_at", { ascending: false })
          .limit(5);
        if (error) throw new Error(`sync_runs read failed: ${error.message}`);
        return json(200, { runs: data ?? [] });
      }
      case "merge_venue": {
        const { data, error } = await supabase.rpc("merge_venue", {
          p_from: body.from_venue_id, p_to: body.to_venue_id, p_dry_run: body.dry_run,
        });
        if (error) return json(422, { error: error.message });
        return json(200, data);
      }
      case "retire_venue": {
        const { data, error } = await supabase.rpc("retire_venue", {
          p_venue: body.venue_id, p_dry_run: body.dry_run,
        });
        if (error) return json(422, { error: error.message });
        return json(200, data);
      }
      case "apply_rod_tree": {
        // 280: dry_run defaults to true, so a call that leaves it out changes nothing.
        const { data, error } = await supabase.rpc("apply_rod_tree", {
          p_user: body.user_id, p_tree: body.tree, p_dry_run: body.dry_run,
        });
        if (error) return json(422, { error: error.message });
        return json(200, { ok: true, result: data });
      }
    }
  } catch (e) {
    console.error("publish-table failed", e instanceof Error ? e.stack ?? e.message : e);
    return json(500, { error: "publish failed" });
  }
});
