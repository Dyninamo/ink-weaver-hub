import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { MAIL_FROM } from "../_shared/site.ts";
import { isListed } from "../_shared/venue_visibility.ts";
import { composeVenueReport } from "./compose.ts";

const DAILY_LIMIT = 5;


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const supabase = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY")
    );

    // Verify auth
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);

    const { session_id, venue_id, email_override, preview } = await req.json();
    if (typeof session_id !== "string" || !session_id || typeof venue_id !== "string" || !venue_id) {
      return json({ error: "session_id and venue_id required" }, 400);
    }

    if (preview !== undefined && typeof preview !== "boolean") return json({ error: "preview must be a boolean" }, 400);

    // Validate email format if provided
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email_override != null && (typeof email_override !== "string" || email_override.length > 254 || !EMAIL_RE.test(email_override))) {
      return json({ error: "Invalid email format" }, 400);
    }

    // Prompt 246 — owner check BEFORE any write or email.
    const { data: session, error: sessionErr } = await supabase
      .from("fishing_sessions")
      .select("venue_id, session_date, duration_minutes, user_id")
      .eq("id", session_id)
      .maybeSingle();
    if (sessionErr) {
      console.error("send-venue-report session lookup error:", sessionErr);
      return json({ error: "Internal error" }, 500);
    }
    if (!session) return json({ error: "Session not found" }, 404);
    if (session.user_id !== user.id) return json({ error: "not your session" }, 403);

    // 304: the venue must be in the directory, listed, and the venue this session was fished at.
    // The cooldown and opt-out below are keyed on venue_id, so a made-up id must never get this far.
    if (session.venue_id !== venue_id) return json({ error: "venue does not match the session" }, 400);
    const { data: venue, error: venueErr } = await supabase
      .from("venues_new")
      .select("name, contact_email, contact_email_source, lifecycle")
      .eq("venue_id", venue_id)
      .maybeSingle();
    if (venueErr) {
      console.error("send-venue-report venue lookup error:", venueErr);
      return json({ error: "Internal error" }, 500);
    }
    if (!venue) return json({ error: "Venue not found" }, 404);
    if (!isListed(venue.lifecycle)) return json({ error: "venue is not listed" }, 403);

    // 1. The report goes only to the address the venue itself has on file.
    //    304: a typed address is never sent to and never written into contact_email; it is kept
    //    as a suggestion (venue_outreach, pending_review) for an admin to confirm.
    const emailTo: string | null = venue.contact_email || null;
    const emailSource: string =
      venue.contact_email_source === "user_submitted" ? "user_submitted" : "scraped";

    if (!emailTo) {
      if (preview === true || !email_override) return json({ status: "no_email" });
      const dayAgo = new Date(Date.now() - 86400000).toISOString();
      const [{ data: same }, { count: mine }] = await Promise.all([
        supabase.from("venue_outreach").select("outreach_id")
          .eq("venue_id", venue_id).eq("status", "pending_review").eq("email_to", email_override).limit(1),
        supabase.from("venue_outreach").select("outreach_id", { count: "exact", head: true })
          .eq("user_id", user.id).eq("status", "pending_review").gte("created_at", dayAgo),
      ]);
      if ((same ?? []).length === 0 && (mine ?? 0) < DAILY_LIMIT) {
        const { error: sugErr } = await supabase.from("venue_outreach").insert({
          venue_id, session_id, user_id: user.id,
          email_to: email_override, email_source: "user_submitted_pending", status: "pending_review",
        });
        if (sugErr) console.error("send-venue-report suggestion save error:", sugErr.message);
      }
      return json({ status: "pending_review" });
    }

    // 3. Check opted_out
    const { data: optedOut, error: optedOutError } = await supabase
      .from("venue_outreach")
      .select("outreach_id")
      .eq("venue_id", venue_id)
      .eq("status", "opted_out")
      .limit(1)
      .maybeSingle();

    if (optedOutError) { console.error("send-venue-report opt-out lookup error:", optedOutError); return json({ error: "Internal error" }, 500); }
    if (optedOut) return json({ status: "opted_out" });

    // 4. Check cooldown (90 days)
    const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000).toISOString();
    const { data: recentSend, error: recentSendError } = await supabase
      .from("venue_outreach")
      .select("outreach_id")
      .eq("venue_id", venue_id)
      .eq("status", "sent")
      .gte("sent_at", ninetyDaysAgo)
      .limit(1)
      .maybeSingle();

    if (recentSendError) { console.error("send-venue-report cooldown lookup error:", recentSendError); return json({ error: "Internal error" }, 500); }
    if (recentSend) return json({ status: "cooldown" });

    // 6. Fetch events
    const { data: events, error: eventsError } = await supabase
      .from("session_events")
      .select("event_type, species, flies_on_cast")
      .eq("session_id", session_id);

    if (eventsError) { console.error("send-venue-report events lookup error:", eventsError); return json({ error: "Internal error" }, 500); }
    const catches = (events || []).filter((e: any) => e.event_type === "catch");
    // 7. Display name
    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("display_name")
      .eq("id", user.id)
      .single();
    if (profileError) { console.error("send-venue-report profile lookup error:", profileError); return json({ error: "Internal error" }, 500); }
    const { subject, body } = composeVenueReport({ displayName: profile?.display_name ?? null, venueName: venue.name, sessionDate: session.session_date, durationMinutes: session.duration_minutes, catches });
    if (preview === true) return json({ status: "preview", to: emailTo, subject, body });

    // 5. Per-user limit: 5 reports per 24 hours. 304: atomic. The log row is written first as
    //    "pending" and counted after, so parallel calls cannot pass the limit.
    const dayAgo = new Date(Date.now() - 86400000).toISOString();
    const { data: reserved, error: reserveErr } = await supabase
      .from("venue_outreach")
      .insert({ venue_id, session_id, user_id: user.id, email_to: emailTo, email_source: emailSource, status: "pending" })
      .select("outreach_id")
      .single();
    if (reserveErr || !reserved) {
      console.error("send-venue-report log insert error:", reserveErr);
      return json({ error: "Internal error" }, 500);
    }
    const { count: inWindow, error: countErr } = await supabase
      .from("venue_outreach")
      .select("outreach_id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .in("status", ["pending", "sent"])
      .gte("created_at", dayAgo);
    if (countErr || (inWindow ?? 0) > DAILY_LIMIT) {
      await supabase.from("venue_outreach").delete().eq("outreach_id", reserved.outreach_id);
      if (countErr) {
        console.error("send-venue-report rate-limit lookup error:", countErr);
        return json({ error: "Internal error" }, 500);
      }
      return json({ error: "daily limit reached" }, 429);
    }

    // 9. Send via Resend
    const resendKey = Deno.env.get("RESEND_API_KEY");
    let status = "failed";
    let errorMessage: string | null = null;

    if (!resendKey) {
      errorMessage = "RESEND_API_KEY not configured";
      console.error(errorMessage);
    } else {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: MAIL_FROM,
            to: [emailTo],
            subject,
            text: body,
          }),
        });

        if (res.ok) {
          status = "sent";
        } else {
          const errBody = await res.text();
          errorMessage = `Resend ${res.status}: ${errBody}`;
          console.error("Resend error:", errorMessage);
        }
      } catch (err: any) {
        errorMessage = err.message || "Resend request failed";
        console.error("Resend exception:", err);
      }
    }

    // 10. Log outreach: the reserved row becomes "sent" or "failed" (a failed one does not count).
    const { error: logErr } = await supabase.from("venue_outreach").update({
      status,
      sent_at: status === "sent" ? new Date().toISOString() : null,
      error_message: errorMessage,
    }).eq("outreach_id", reserved.outreach_id);
    if (logErr) console.error("send-venue-report log update error:", logErr.message);

    return json({ status });
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("send-venue-report error:", err);
    return json({ error: "Internal error" }, 500);
  }
});
