import { corsHeaders } from "../_shared/cors.ts";
import { pickUsableVenue } from "../_shared/venue_visibility.ts";
import { callAnthropic } from "../_shared/anthropic.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { consumeAiQuota, AI_QUOTA_EXCEEDED_MESSAGE } from "../_shared/ai_quota.ts";
import { capString, cleanWeatherSnapshot, GHILLIE_PROMPT_MAX, GHILLIE_SURFACES, VENUE_NAME_MAX } from "../_shared/ai_input.ts";
import { buildSystemPrompt, checkDate, findCacheHit, flyBlock, isClosed, type Grounding, type RankedFly } from "./logic.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

interface AskBody {
  question: string;
  surface?: "queries_tab" | "pre_session" | "mid_session" | "venue_detail";
  venue_id?: string | null;
  venue_name?: string | null;
  venue_type?: "stillwater" | "river" | null;
  session_id?: string | null;
  weather_snapshot?: Record<string, unknown> | null;
  /** 312: the day the question is about (YYYY-MM-DD); default today in London. */
  date?: string | null;
}

interface ChipAction {
  category: "swap_in" | "change_line" | "retrieve" | "spot" | "method";
  label: string;
  detail?: string;
  fly_name?: string;  // Canonical fly name; required when category="swap_in" (per prompt 187).
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing bearer token" }, 401);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    const user = userData.user;

    // 306 S8/S9: a bad body is a 400; every check below runs before the quota is taken.
    let body: AskBody;
    try { body = (await req.json()) as AskBody; } catch { body = null as unknown as AskBody; }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "body must be JSON" }, 400);
    }
    const question = (typeof body.question === "string" ? body.question : "").trim();
    if (question.length < 3 || question.length > 500) {
      return jsonResponse({ error: "Question must be 3-500 characters" }, 400);
    }

    const surface = body.surface ?? "queries_tab";
    if (!(GHILLIE_SURFACES as readonly string[]).includes(surface as string)) {
      return jsonResponse({ error: "surface is not one of the allowed values" }, 400);
    }
    if (body.venue_id != null && (typeof body.venue_id !== "string" || body.venue_id.length > 64)) {
      return jsonResponse({ error: "venue_id must be at most 64 characters" }, 400);
    }
    if (body.venue_type != null && body.venue_type !== "stillwater" && body.venue_type !== "river") {
      return jsonResponse({ error: "venue_type must be stillwater or river" }, 400);
    }
    // 312: the day asked about, inside get-venue-advice's window, checked before any paid call.
    const dateCheck = checkDate(body.date, new Date());
    if (dateCheck.ok === false) return jsonResponse({ error: dateCheck.error }, 400);
    const date = dateCheck.date;
    const venueId: string | null = body.venue_id || null;
    // The client's name, cut to 120; replaced by the stored name when venue_id resolves.
    let venueName: string | null = capString(body.venue_name, VENUE_NAME_MAX);
    const weather = cleanWeatherSnapshot(body.weather_snapshot);

    // ─── Resolve venue → water_type_id (prompt 152) ──────────────────────
    // Use service-role client for the lookup so RLS doesn't block (venues_new
    // and water_types are public-read but fly_water_type_monthly may be
    // service-only). Auth has already been validated above.
    const adminClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    );

    // ─── Cache (prompt 247): same user, same normalised question, same
    // venue_id (or both null), same surface, same day (312), still inside cached_until.
    // A hit costs no quota, no Anthropic call and inserts no row.
    {
      let cacheQuery = adminClient
        .from("user_queries")
        .select("query_id, question, target_date, answer_narrative, answer_chips, confidence, model, created_at")
        .eq("user_id", user.id)
        .eq("surface", surface)
        .eq("target_date", date)
        .neq("model", "fallback")
        .gt("cached_until", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(100);
      cacheQuery = venueId
        ? cacheQuery.eq("venue_id", venueId)
        : cacheQuery.is("venue_id", null);
      const { data: cachedRows, error: cacheErr } = await cacheQuery;
      if (cacheErr) {
        console.error("ask-ghillie cache lookup failed", cacheErr);
      } else {
        const hit = findCacheHit(cachedRows as any[], question, date);
        if (hit) {
          return jsonResponse({
            query_id: (hit as any).query_id,
            narrative: (hit as any).answer_narrative,
            chips: (hit as any).answer_chips ?? [],
            confidence: (hit as any).confidence,
            model: (hit as any).model,
            created_at: (hit as any).created_at,
            date,
            cached: true,
          });
        }
      }
    }

    let waterTypeId: number | null = null;
    let waterTypeLabel: string | null = null;

    const ARCHETYPE_DEFAULTS: Record<string, { water_type_id: number; label: string }> = {
      river:      { water_type_id: 4, label: "River - Chalkstream" },
      stillwater: { water_type_id: 2, label: "Large Reservoir" },
    };

    if (venueId) {
      // 296: a listed venue, or a provisional one this angler asked for.
      const { data: vRows } = await adminClient
        .from("venues_new")
        .select("venue_id, name, lifecycle, water_type_id, water_types(water_type)")
        .eq("venue_id", venueId)
        .limit(1);
      const vRow = await pickUsableVenue(adminClient, vRows as any[], user.id);
      if (typeof (vRow as any)?.name === "string" && (vRow as any).name) venueName = (vRow as any).name; // 306
      waterTypeId = (vRow as any)?.water_type_id ?? null;
      waterTypeLabel = (vRow as any)?.water_types?.water_type ?? null;
    } else if (venueName && venueName !== "Home") {
      const { data: vRows } = await adminClient
        .from("venues_new")
        .select("venue_id, lifecycle, water_type_id, water_types(water_type)")
        .eq("name", venueName)
        .limit(10);
      const vRow = await pickUsableVenue(adminClient, vRows as any[], user.id);
      waterTypeId = (vRow as any)?.water_type_id ?? null;
      waterTypeLabel = (vRow as any)?.water_types?.water_type ?? null;
    }

    // Home sessions: fall back to archetype default keyed off venue_type
    if (waterTypeId === null && body.venue_type) {
      const archetype = ARCHETYPE_DEFAULTS[body.venue_type];
      if (archetype) {
        waterTypeId = archetype.water_type_id;
        waterTypeLabel = `${archetype.label} (archetype)`;
      }
    }

    // ─── 312: ground on the same advice the card shows ───────────────────
    // One advice path: get-venue-advice, called as this user. No prose is asked for, so the
    // call costs no paid text and shares the card's cache entry.
    // deno-lint-ignore no-explicit-any
    let advice: Record<string, any> | null = null;
    if (venueId) {
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/get-venue-advice`, {
          method: "POST",
          headers: { Authorization: authHeader, apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ venue_id: venueId, date, include_prose: false }),
          signal: AbortSignal.timeout(25000),
        });
        if (res.ok) {
          const json = await res.json();
          if (json && typeof json === "object" && json.venue) advice = json;
        } else {
          await res.body?.cancel();
          console.warn("ask-ghillie: get-venue-advice answered", res.status);
        }
      } catch (err) {
        console.warn("ask-ghillie: get-venue-advice failed", (err as Error)?.name ?? "error");
      }
    }
    if (advice?.venue?.name) venueName = String(advice.venue.name).slice(0, VENUE_NAME_MAX);

    // ─── No advice: the month's fly order for the water type (fly_month_rank, 311) ───
    const monthIdx = Number(date.slice(5, 7)); // 1..12
    const month = new Date(`${date}T12:00:00Z`).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
    let rankedFlies: RankedFly[] = [];
    if (!advice && waterTypeId) {
      const { data: flies, error: flyErr } = await adminClient
        .from("fly_month_rank")
        .select("pattern_name, rank, suitability")
        .eq("water_type_id", waterTypeId)
        .eq("month", monthIdx)
        .lte("rank", 10)
        .order("rank", { ascending: true });
      if (flyErr) console.error("ask-ghillie fly_month_rank read failed", flyErr.message);
      rankedFlies = (flies as RankedFly[]) ?? [];
    }

    const ctxLines: string[] = [];
    if (venueName) ctxLines.push(`Venue: ${venueName}`);
    if (!advice && waterTypeLabel) ctxLines.push(`Water type: ${waterTypeLabel}`);
    if (!advice && weather) {
      // 306: numbers only, read in either spelling the PWA sends.
      const w = weather;
      const bits: string[] = [];
      const temp = w.temp_c ?? w.temp, wind = w.wind_mph ?? w.wind_speed, pressure = w.pressure_mb ?? w.pressure;
      if (temp != null) bits.push(`${temp}°C`);
      if (wind != null) bits.push(`${wind} mph wind`);
      if (w.wind_dir) bits.push(`from ${w.wind_dir}`);
      if (pressure != null) bits.push(`${pressure} mb`);
      if (w.cloud_pct != null) bits.push(`${w.cloud_pct}% cloud`);
      if (bits.length) ctxLines.push(`Weather: ${bits.join(", ")}`);
    }
    ctxLines.push(`Date: ${date} (${month})`);

    const grounding: Grounding = advice
      ? { kind: "advice", advice, date }
      : rankedFlies.length > 0
      ? { kind: "flies", text: flyBlock(rankedFlies, waterTypeLabel, month) }
      : { kind: "none" };
    // A venue was asked about but its advice could not be read: the answer is marked low.
    const groundingFailed = !!venueId && !advice;
    const grounded = grounding.kind !== "none";
    const systemPrompt = buildSystemPrompt(grounding);

    const userPrompt = `${ctxLines.join("\n")}\n\nQuestion: ${question}`;
    if (userPrompt.length > GHILLIE_PROMPT_MAX) {
      return jsonResponse({ error: "Question is too long" }, 400);
    }

    // Quota (prompt 247): consumed immediately before the paid call.
    if (!(await consumeAiQuota(adminClient, user.id, "ask-ghillie", 30))) {
      return jsonResponse({ error: AI_QUOTA_EXCEEDED_MESSAGE }, 429);
    }

    let narrative = "I can't reach the guide right now — try again shortly.";
    let chips: ChipAction[] = [];
    let confidence: "high" | "medium" | "low" = "low";
    let model = "fallback";

    try {
      const result = await callAnthropic({
        systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
        maxTokens: 1024,
        temperature: 0.4,
      });
      const cleaned = result.text.replace(/```json\s*|\s*```/g, "").trim();
      try {
        const parsed = JSON.parse(cleaned);
        if (typeof parsed.narrative === "string") narrative = parsed.narrative;
        if (Array.isArray(parsed.chips)) {
          chips = parsed.chips
            .filter((c: any) => c && typeof c.category === "string" && typeof c.label === "string")
            .map((c: any) => ({
              category: c.category,
              label: c.label,
              detail: typeof c.detail === "string" ? c.detail : undefined,
              fly_name: c.category === "swap_in" && typeof c.fly_name === "string"
                ? c.fly_name.trim()
                : undefined,
            }))
            .slice(0, 5);
        }
        if (parsed.confidence === "low" || groundingFailed) {
          confidence = "low";
        } else if (grounded) {
          confidence = "high";
        } else {
          confidence = "medium";
        }
        model = result.model;
      } catch (parseErr) {
        console.warn("ask-ghillie JSON parse failed", {
          model: result.model,
          stop_reason: (result as any).stop_reason,
          raw_preview: cleaned.slice(0, 200),
          parse_error: String(parseErr),
        });
        narrative = "I had a hiccup parsing the guide's reply — please try again.";
        chips = [];
        confidence = "low";
        model = result.model;
      }
    } catch (err) {
      console.error("Anthropic call failed", err);
      narrative = "I can't reach the guide right now — try again shortly.";
    }

    // 304: a session id from the caller is stored only when that session is theirs.
    let ownSessionId: string | null = null;
    if (typeof body.session_id === "string" && body.session_id) {
      const { data: own, error: ownErr } = await adminClient
        .from("fishing_sessions").select("id")
        .eq("id", body.session_id).eq("user_id", user.id).maybeSingle();
      if (ownErr) console.error("ask-ghillie session check failed", ownErr.message);
      ownSessionId = own?.id ?? null;
    }

    // Persist
    const { data: saved, error: saveErr } = await supabase
      .from("user_queries")
      .insert({
        user_id: user.id,
        surface,
        question,
        venue_id: venueId,
        venue_name: venueName,
        session_id: ownSessionId,
        weather_snapshot: weather,
        answer_narrative: narrative,
        answer_chips: chips,
        confidence,
        model,
        cached_until: new Date(Date.now() + 1000 * 60 * 60 * 6).toISOString(),
        target_date: date,
        grounding: advice ? {
          source: "get-venue-advice",
          date,
          venue_id: venueId,
          plan_kind: advice.plan_kind ?? null,
          plan_rows: Array.isArray(advice.tactical_plan) ? advice.tactical_plan.length : 0,
          closed: isClosed(advice),
        } : rankedFlies.length > 0 ? {
          source: "fly_month_rank",
          date,
          water_type_id: waterTypeId,
          water_type: waterTypeLabel,
          month: monthIdx,
          fly_count: rankedFlies.length,
          archetype: !venueId && (venueName === "Home" || !venueName),
        } : null,
      })
      .select()
      .single();

    if (saveErr) {
      console.error("Save query failed", saveErr);
      return jsonResponse(
        {
          query_id: null,
          narrative,
          chips,
          confidence,
          model,
          warning: "Answer not saved",
        },
        200
      );
    }

    return jsonResponse({
      query_id: saved.query_id,
      narrative,
      chips,
      confidence,
      model,
      created_at: saved.created_at,
      date,
    });
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("ask-ghillie error", err);
    return jsonResponse({ error: "Internal error" }, 500);
  }
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
