// Prompt 296 — master's write path for venue requests. Admin only (194 pattern).
// Body: { rows: [{ request_id, ...fields }] } and/or { insert: [...] }, at most 500 each.
// One transaction per call (admin_update_venue_requests); a field that is not allowed refuses the whole call.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { parseUpdateBody } from "./body.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const auth = await requireAdmin(req);
  if (!auth.ok) return json(auth.status, { error: auth.error });

  if (req.method !== "POST") return json(405, { error: "POST a JSON body" });
  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "body must be JSON" }); }
  const body = parseUpdateBody(raw);
  if (!body.ok) return json(400, { error: body.error });

  try {
    const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    const { data, error } = await sb.rpc("admin_update_venue_requests", { p_rows: body.rows, p_insert: body.insert });
    if (error) {
      console.error("[admin-update-venue-requests]", error.message);
      // A value the table refuses (a check, a bad timestamp) is the caller's to fix; nothing was written.
      const status = /^(22|23)/.test(error.code ?? "") ? 400 : 500;
      return json(status, { error: error.message });
    }
    return json(200, data);
  } catch (e) {
    console.error("[admin-update-venue-requests]", e);
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
