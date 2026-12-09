// Prompt 296 — master's write path for venue requests. Admin only (194 pattern).
// Body: { rows: [{ request_id, ...fields }] } and/or { insert: [...] }, at most 500 each.
// 297: { action: "reject_venue", venue_id, reason, dry_run } or { action: "undo_reject_venue", log_id, dry_run };
// dry_run is true unless sent as false. The reply is the database function's report.
// One transaction per call (admin_update_venue_requests); a field that is not allowed refuses the whole call.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { isActionBody, parseActionBody, parseUpdateBody } from "./body.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const auth = await requireAdmin(req);
  if (!auth.ok) return json(auth.status, { error: auth.error });

  if (req.method !== "POST") return json(405, { error: "POST a JSON body" });
  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "body must be JSON" }); }
  // A value the table refuses (a check, a bad timestamp, a venue that cannot be rejected) is the
  // caller's to fix; nothing was written.
  // deno-lint-ignore no-explicit-any
  const failure = (error: any) => {
    console.error("[admin-update-venue-requests]", error.message);
    return json(/^(22|23)/.test(error.code ?? "") ? 400 : 500, { error: error.message });
  };

  if (isActionBody(raw)) {
    const act = parseActionBody(raw);
    if (!act.ok) return json(400, { error: act.error });
    try {
      const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
      const { data, error } = act.action === "reject_venue"
        ? await sb.rpc("reject_venue", { p_venue: act.venue_id, p_reason: act.reason, p_dry_run: act.dry_run })
        : await sb.rpc("undo_reject_venue", { p_log_id: act.log_id, p_dry_run: act.dry_run });
      if (error) return failure(error);
      console.log(`[admin-update-venue-requests] ${act.action} dry_run=${act.dry_run}`);
      return json(200, data);
    } catch (e) {
      console.error("[admin-update-venue-requests]", e);
      return json(500, { error: e instanceof Error ? e.message : String(e) });
    }
  }

  const body = parseUpdateBody(raw);
  if (!body.ok) return json(400, { error: body.error });

  try {
    const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    const { data, error } = await sb.rpc("admin_update_venue_requests", { p_rows: body.rows, p_insert: body.insert });
    if (error) return failure(error);
    return json(200, data);
  } catch (e) {
    console.error("[admin-update-venue-requests]", e);
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
