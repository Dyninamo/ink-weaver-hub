import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { requireAdmin } from "../_shared/admin_auth.ts";
import { requireEnv } from "../_shared/env.ts";
import { buildFcmMessage, deliverAlerts, validateAlerts, parseServiceAccount } from "../_shared/push_message.ts";
import { accessToken } from "../_shared/fcm_auth.ts";
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response('ok', { headers: corsHeaders });
  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) return reply(auth.status, { error: auth.error });
    const sa = parseServiceAccount(Deno.env.get("FCM_SERVICE_ACCOUNT"));
    if (!sa) return reply(503, { error: "push not configured" });
    let body: unknown;
    try { body = await req.json(); } catch { return reply(400, { error: "invalid alerts" }); }
    const alerts = validateAlerts(body);
    if (!alerts) return reply(400, { error: "invalid alerts" });
    if (!alerts.length) return reply(200, { results: [] });
    let googleToken: string;
    try { googleToken = await accessToken(sa); }
    catch (error) { console.error("push auth failed", (error as Error).message); return reply(502, { error: "push auth failed" }); }
    const admin = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    // Page the one user-filtered lookup so the API row cap does not silently omit devices.
    const devices: Array<{ user_id: string; token: string }> = [];
    const users = [...new Set(alerts.map(a => a.user_id))];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.from("push_devices").select("user_id, token").in("user_id", users).order("id").range(offset, offset + 999);
      if (error) throw new Error(`push_devices read failed: ${error.message}`);
      devices.push(...(data ?? []));
      if (!data?.length || data.length < 1000) break;
    }
    const results = await deliverAlerts(alerts, devices, {
      send: async (alert, token) => {
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
          method: "POST", headers: { Authorization: `Bearer ${googleToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(buildFcmMessage(alert, token)), signal: AbortSignal.timeout(15000),
        });
        let unregistered = false;
        if (!response.ok) {
          const text = await response.text();
          try { unregistered = JSON.parse(text)?.error?.details?.some((d: {errorCode?: string}) => d.errorCode === "UNREGISTERED") === true; }
          catch { console.error("FCM returned a non-JSON error", response.status); }
        }
        return { status: response.status, unregistered };
      },
      remove: async token => { const { error } = await admin.from("push_devices").delete().eq("token", token); if (error) throw new Error("stale device delete failed"); },
      log: status => console.error("FCM send failed", status),
    });
    return reply(200, { results });
  } catch (error) { console.error("send-notification failed", error); return reply(500, { error: "Internal error" }); }
});
