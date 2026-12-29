import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { requireUser } from "../_shared/user_auth.ts";
import { requireEnv } from "../_shared/env.ts";
import { INCIDENT_FALLBACK_EMAIL, MAIL_FROM } from "../_shared/site.ts";
import { pickUsableVenue } from "../_shared/venue_visibility.ts";
import { incidentEmail, runIncident } from "./logic.ts";
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response('ok', { headers: corsHeaders });
  try {
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;
    let body: unknown;
    try { body = await req.json(); } catch { return reply(400, { error: "invalid report" }); }
    const admin = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    const userClient = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization")! } } });
    const answer = await runIncident(body, {
      claim: async report => {
        const { data, error } = await admin.rpc("claim_incident_report", { p_user: auth.user.id, p_report: report });
        if (error) throw new Error(`incident claim failed: ${error.message}`);
        return data;
      },
      forward: async report => {
        const key = Deno.env.get("RESEND_API_KEY");
        if (!key) return { status: 503, error: "email not configured" };
        let recipient = INCIDENT_FALLBACK_EMAIL, venueName: string | null = null;
        if (report.venue_id) {
          // User-scoped read also hides other agents' test venues. Service helpers preserve provisional visibility.
          const { data, error } = await userClient.from("venues_new").select("venue_id, name, lifecycle, incident_email").eq("venue_id", report.venue_id);
          if (error) throw new Error(`incident venue read failed: ${error.message}`);
          const venue = await pickUsableVenue(admin, data, auth.user.id);
          if (venue) { venueName = venue.name; recipient = venue.incident_email || recipient; }
        }
        const prefix = `${auth.user.id}/${report.id}`;
        const { data: photos, error: listError } = await admin.storage.from("incident-photos").list(prefix, { limit: 10, sortBy: { column: "name", order: "asc" } });
        if (listError) throw new Error(`incident photos list failed: ${listError.message}`);
        const paths = (photos ?? []).filter(p => /^[1-3]\.jpg$/.test(p.name)).slice(0, 3).map(p => `${prefix}/${p.name}`);
        let urls: string[] = [];
        if (paths.length) {
          const { data, error } = await admin.storage.from("incident-photos").createSignedUrls(paths, 604800);
          if (error || data?.some(p => p.error || !p.signedUrl)) throw new Error("incident photo signing failed");
          urls = (data ?? []).map(p => p.signedUrl);
        }
        const email = incidentEmail(report, venueName, urls);
        let payload = report.forward_payload;
        if (!payload) {
          const candidate = { from: MAIL_FROM, to: recipient, ...email };
          const { data, error } = await admin.from("incident_reports").update({ forward_payload: candidate })
            .eq("id", report.id).eq("user_id", auth.user.id).is("forward_payload", null).select("forward_payload").maybeSingle();
          if (error) throw new Error(`incident payload save failed: ${error.message}`);
          payload = data?.forward_payload;
          if (!payload) {
            const { data: saved, error: readError } = await admin.from("incident_reports").select("forward_payload")
              .eq("id", report.id).eq("user_id", auth.user.id).single();
            if (readError || !saved?.forward_payload) throw new Error("incident payload read failed");
            payload = saved.forward_payload;
          }
        }
        let response: Response;
        try {
          response = await fetch("https://api.resend.com/emails", {
            method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `incident/${report.id}` },
            body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
          });
        } catch { console.error("incident email request failed"); return { status: 502, error: "forward failed" }; }
        if (!response.ok) { console.error("incident email failed", response.status); return { status: 502, error: "forward failed" }; }
        return { status: 200, recipient: payload.to };
      },
      stamp: async (id, recipient) => {
        const { error } = await admin.from("incident_reports").update({ forwarded_to: [recipient], forwarded_at: new Date().toISOString() }).eq("id", id).eq("user_id", auth.user.id);
        if (error) throw new Error(`incident forwarded stamp failed: ${error.message}`);
      },
    });
    return reply(answer.status, answer.body);
  } catch (error) { console.error("report-incident failed", error); return reply(500, { error: "Internal error" }); }
});
