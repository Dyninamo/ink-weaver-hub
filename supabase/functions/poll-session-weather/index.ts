import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser, forbiddenResponse } from "../_shared/user_auth.ts";
import { pickWeatherPosition } from "./position.ts";
import { snapshotClock } from "./clock.ts";
import { getOpenWeather, owmDeps } from "../_shared/openweather.ts";
import { readJsonBody, badBodyResponse } from "../_shared/body.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

/** Convert wind degrees to 16-point compass direction */
function degreesToCompass(deg: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  const idx = Math.round(((deg % 360 + 360) % 360) / 22.5) % 16;
  return dirs[idx];
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Per prompt 190: require authenticated user
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;
    const user = auth.user;

    const { session_id } = await readJsonBody(req);
    if (!session_id) {
      return new Response(
        JSON.stringify({ error: "session_id required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY")
    );

    // ── Fetch session ──────────────────────────────────────────
    const { data: session, error: sessionErr } = await supabase
      .from("fishing_sessions")
      .select("id, user_id, venue_name, venue_id, latitude, longitude, end_latitude, end_longitude, gps_start_lat, gps_start_lon, weather_log, is_active")
      .eq("id", session_id)
      .single();

    if (sessionErr || !session) {
      return new Response(
        JSON.stringify({ error: "Session not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if ((session as any).user_id !== user.id) {
      return forbiddenResponse("Forbidden — session not yours", corsHeaders);
    }
    if (!session.is_active) {
      return new Response(
        JSON.stringify({ error: "Session is not active — weather polling skipped" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Where the weather is for (prompt 294) ───────────────────
    // The venue by id; with no venue_id (Home, or a name that matched no venue) the angler's own
    // latest position for this session. Never a name match: "Home" used to match "Home Fishery".
    const s = session as any;
    let venueRow: { latitude: number | null; longitude: number | null } | null = null;
    let trailPoint: { latitude: number | null; longitude: number | null } | null = null;
    let eventPoint: { latitude: number | null; longitude: number | null } | null = null;
    if (s.venue_id) {
      const { data, error } = await supabase
        .from("venues_new").select("latitude, longitude").eq("venue_id", s.venue_id).maybeSingle();
      if (error) console.warn("poll-session-weather venue read failed:", error.message);
      venueRow = data;
    }
    if (!venueRow?.latitude || !venueRow?.longitude) {
      const [trail, event] = await Promise.all([
        supabase.from("session_trails").select("latitude, longitude")
          .eq("session_id", session_id)
          .not("latitude", "is", null).not("longitude", "is", null)
          .order("timestamp", { ascending: false, nullsFirst: false })
          .order("sort_order", { ascending: false })
          .limit(1).maybeSingle(),
        supabase.from("session_events").select("latitude, longitude")
          .eq("session_id", session_id)
          .not("latitude", "is", null).not("longitude", "is", null)
          .order("event_time", { ascending: false, nullsFirst: false })
          .order("sort_order", { ascending: false })
          .limit(1).maybeSingle(),
      ]);
      if (trail.error) console.warn("poll-session-weather trail read failed:", trail.error.message);
      if (event.error) console.warn("poll-session-weather event read failed:", event.error.message);
      trailPoint = trail.data; eventPoint = event.data;
    }
    const venue = pickWeatherPosition({
      venue: venueRow,
      latestTrailPoint: trailPoint,
      latestEventWithPosition: eventPoint,
      sessionPositions: [
        { latitude: s.end_latitude, longitude: s.end_longitude },
        { latitude: s.latitude, longitude: s.longitude },
        { latitude: s.gps_start_lat, longitude: s.gps_start_lon },
      ],
    });

    if (!venue) {
      return new Response(
        JSON.stringify({ skipped: "no position" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Call OpenWeatherMap Current Weather API ─────────────────
    const apiKey = Deno.env.get("OPENWEATHER_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "OPENWEATHER_API_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 304: through the shared 30-minute cache; only an uncached call counts against the daily
    // cap. An answer older than 30 minutes is never logged as the weather now.
    const ow = await getOpenWeather(owmDeps(supabase, apiKey), user.id, "weather", Number(venue.latitude), Number(venue.longitude));
    console.log(`poll-session-weather OpenWeather source=${ow.source}`);
    if (ow.source === "capped" || ow.source === "stale") {
      return new Response(
        JSON.stringify({ skipped: "weather unavailable" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const owm = ow.data;
    if (!owm?.main || !owm?.wind) {
      console.error("poll-session-weather OpenWeather error:", ow.status);
      return new Response(
        JSON.stringify({ error: "Weather API error" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Build weather snapshot ─────────────────────────────────
    // 298: the instant, the position's UTC offset, and "HH:MM" on the position's clock.
    const clock = snapshotClock(Date.now(), owm.timezone);

    const snapshot = {
      time: clock.time,                                                // "HH:MM" at the position
      observed_at: clock.observed_at,                                  // the instant, UTC
      utc_offset_min: clock.utc_offset_min,                            // minutes ahead of UTC there
      temp: Math.round(owm.main.temp * 10) / 10,                      // Celsius
      wind_speed: Math.round(owm.wind.speed * 2.237 * 10) / 10,       // m/s → mph
      wind_dir: degreesToCompass(owm.wind?.deg ?? 0),                  // 16-point compass
      precip: owm.rain?.["1h"] ?? 0,                                   // mm in last hour
      pressure: owm.main.pressure,                                     // hPa
      humidity: owm.main.humidity,                                     // %
      conditions: owm.weather?.[0]?.description ?? null,               // "overcast clouds" etc.
      position_source: venue.position_source,                          // 294: "venue" | "angler"
    };

    // ── Append to weather_log ──────────────────────────────────
    const currentLog: any[] = session.weather_log || [];
    const updatedLog = [...currentLog, snapshot];

    const { error: updateErr } = await supabase
      .from("fishing_sessions")
      .update({ weather_log: updatedLog })
      .eq("id", session_id);

    if (updateErr) {
      console.error("poll-session-weather weather_log update error:", updateErr);
      return new Response(
        JSON.stringify({ error: "Failed to update weather_log" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Weather logged for session ${session_id}: ${snapshot.temp}°C, ${snapshot.wind_speed}mph ${snapshot.wind_dir} (entry #${updatedLog.length})`);

    return new Response(
      JSON.stringify({ success: true, snapshot, total_entries: updatedLog.length, weather_cached: ow.source === "cache" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const badBody = badBodyResponse(err, corsHeaders);
    if (badBody) return badBody;
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("poll-session-weather error:", err);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
