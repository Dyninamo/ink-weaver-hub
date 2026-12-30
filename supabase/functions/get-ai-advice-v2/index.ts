import { mayUseDiarySummary } from "../_shared/advice_privacy.ts";
// Deploy marker: prompt 209 — force redeploy 2026-05-14 to surface 207's
// slice consumer (slice_used/slice_built_at/slice_top_flies response
// fields). Behaviour unchanged; this comment exists solely to bust the
// Supabase Functions deploy cache.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { getPredictionParams, getVenueProfile } from "../_shared/prediction-params.ts";
import type { PredictionParams } from "../_shared/prediction-params.ts";
import { callAnthropic } from "../_shared/anthropic.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser, forbiddenResponse } from "../_shared/user_auth.ts";
import { LISTED_LIFECYCLES, pickUsableVenue } from "../_shared/venue_visibility.ts";
import { consumeAiQuota, AI_QUOTA_EXCEEDED_MESSAGE } from "../_shared/ai_quota.ts";
import { checkVenueAndDate } from "../_shared/ai_input.ts";
import { resolveTestInputs, TestInputError } from "../_shared/test_inputs.ts";
import { testAdviceForecast, testInputsMarker } from "../_shared/test_forecast.ts";
import { isAdminEmail } from "../_shared/admin_auth.ts";
import { getMet, londonNoonMs, metStepAt, MS_TO_MPH } from "../_shared/metno_fetch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ================================================================
// TYPES
// ================================================================

interface Forecast {
  temp: number;
  wind_speed_ms: number;
  wind_speed_mph: number;
  wind_dir: string;
  precip_mm_hr: number;
  pressure: number;
  humidity: number;
  conditions: string;
  is_historical: boolean;
  source?: "test"; // 331: set only when built from a test login's weather
}

interface ReportRow {
  venue: string;
  date: string;
  year: number | null;
  rod_average: number | null;
  methods: string[] | null;
  flies: string[] | null;
  best_spots: string[] | null;
  summary: string | null;
  t_mean_week: number | null;
  wind_speed_mean_week: number | null;
  precip_total_mm_week: number | null;
  pressure_mean_week: number | null;
  humidity_mean_week: number | null;
}

interface WeightedPeriod {
  weather: any;
  techniques: any[];
  spots: any[];
  flies: any[];
  catches: number;
  catch_by_hour: Record<string, number>;
  weight: number;
}

// ================================================================
// HELPERS
// ================================================================

function getSeason(dateStr: string): string {
  const month = new Date(dateStr).getMonth() + 1;
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

function getISOWeek(dateStr: string): number {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function isWithinWeekWindow(reportDate: string, targetWeek: number, window: number): boolean {
  const reportWeek = getISOWeek(reportDate);
  const diff = Math.abs(reportWeek - targetWeek);
  return Math.min(diff, 52 - diff) <= window;
}

function daysBetween(a: string, b: string): number {
  return Math.abs(
    (new Date(a).getTime() - new Date(b).getTime()) / 86400000
  );
}

function getWindQuadrant(dir: string): string {
  const q: Record<string, string> = {
    N: "N", NNE: "N", NE: "N", ENE: "E", E: "E", ESE: "E",
    SE: "E", SSE: "S", S: "S", SSW: "S", SW: "S", WSW: "W",
    W: "W", WNW: "W", NW: "N", NNW: "N",
  };
  return q[dir] || "N";
}

/** Categorise hourly precipitation rate (mm/hr) */
function precipCatHourly(mm: number): number {
  if (mm == null || mm < 0.1) return 0;  // Dry
  if (mm < 1) return 1;                  // Light
  if (mm < 4) return 2;                  // Moderate
  return 3;                               // Heavy
}

/** Categorise weekly precipitation total (mm/week) */
function precipCatWeekly(mm: number | null): number {
  if (mm == null || mm < 2) return 0;    // Dry
  if (mm < 10) return 1;                 // Light
  if (mm < 25) return 2;                 // Moderate
  return 3;                               // Heavy
}

/** Categorise daily precipitation total (mm/day) */
function precipCatDaily(mm: number): number {
  if (mm == null || mm < 0.5) return 0;  // Dry
  if (mm < 3) return 1;                  // Light
  if (mm < 8) return 2;                  // Moderate
  return 3;                               // Heavy
}

const PRECIP_CAT_NAMES = ["Dry", "Light", "Moderate", "Heavy"];

function degreesToCompass(deg: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round(((deg % 360 + 360) % 360) / 22.5) % 16];
}

function weatherDistanceReport(
  fc: Forecast, r: ReportRow, params: PredictionParams
): number {
  let totalWeight = 0;
  let totalDist = 0;

  if (fc.temp != null && r.t_mean_week != null) {
    totalDist += params.w_temperature * Math.abs(fc.temp - r.t_mean_week) / 10;
    totalWeight += params.w_temperature;
  }
  if (fc.wind_speed_ms != null && r.wind_speed_mean_week != null) {
    totalDist +=
      params.w_wind_speed *
      Math.abs(fc.wind_speed_ms - r.wind_speed_mean_week) / 5;
    totalWeight += params.w_wind_speed;
  }
  if (params.w_precipitation > 0) {
    const fcCat = precipCatHourly(fc.precip_mm_hr);
    const rCat = precipCatWeekly(r.precip_total_mm_week);
    totalDist += params.w_precipitation * Math.abs(fcCat - rCat) / 3;
    totalWeight += params.w_precipitation;
  }
  if (params.w_pressure > 0 && fc.pressure != null && r.pressure_mean_week != null) {
    totalDist += params.w_pressure * Math.abs(fc.pressure - r.pressure_mean_week) / 30;
    totalWeight += params.w_pressure;
  }
  if (params.w_humidity > 0 && fc.humidity != null && r.humidity_mean_week != null) {
    totalDist += params.w_humidity * Math.abs(fc.humidity - r.humidity_mean_week) / 30;
    totalWeight += params.w_humidity;
  }

  return totalWeight > 0 ? totalDist / totalWeight : 1.0;
}

function weatherDistancePeriod(fc: Forecast, periodWeather: any): number {
  if (!periodWeather) return 1.0;
  let total = 0;
  let n = 0;

  if (fc.temp != null && periodWeather.temp != null) {
    total += Math.abs(fc.temp - periodWeather.temp) / 10;
    n++;
  }
  if (fc.wind_speed_mph != null && periodWeather.wind_speed != null) {
    total += Math.abs(fc.wind_speed_mph - periodWeather.wind_speed) / 15;
    n++;
  }
  if (fc.wind_dir && periodWeather.wind_dir) {
    const fcQ = getWindQuadrant(fc.wind_dir);
    const pQ = getWindQuadrant(periodWeather.wind_dir);
    const quads = ["N", "E", "S", "W"];
    const diff = Math.abs(quads.indexOf(fcQ) - quads.indexOf(pQ));
    total += Math.min(diff, 4 - diff) / 2;
    n++;
  }
  if (fc.precip_mm_hr != null && periodWeather.precip != null) {
    total +=
      Math.abs(
        precipCatHourly(fc.precip_mm_hr) - precipCatHourly(periodWeather.precip)
      ) / 3;
    n++;
  }

  return n > 0 ? total / n : 1.0;
}

function recencyWeight(
  reportDate: string, targetDate: string, yearDecay: number
): number {
  const days = daysBetween(reportDate, targetDate);
  return Math.pow(yearDecay, days / 365);
}

function rankItems(
  reports: (ReportRow & { weight: number })[],
  field: "methods" | "flies" | "best_spots",
  topN: number
): { name: string; frequency: number; score: number }[] {
  const scores = new Map<string, { freq: number; score: number }>();
  for (const r of reports) {
    const items = r[field];
    if (!items || !Array.isArray(items)) continue;
    for (const item of items) {
      const name = String(item).trim();
      if (!name) continue;
      const e = scores.get(name) ?? { freq: 0, score: 0 };
      e.freq += 1;
      e.score += r.weight;
      scores.set(name, e);
    }
  }
  return Array.from(scores.entries())
    .map(([name, { freq, score }]) => ({
      name,
      frequency: freq,
      score: Math.round(score * 100) / 100,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}

function predictRodAverage(
  reports: (ReportRow & { weight: number })[]
): { predicted: number; range: [number, number]; confidence: string } {
  const valid = reports.filter((r) => r.rod_average != null && r.rod_average > 0);
  if (valid.length === 0)
    return { predicted: 0, range: [0, 0], confidence: "LOW" };

  let totalW = 0;
  let weightedSum = 0;
  const vals: number[] = [];
  for (const r of valid) {
    weightedSum += r.rod_average! * r.weight;
    totalW += r.weight;
    vals.push(r.rod_average!);
  }
  const predicted = Math.round((weightedSum / totalW) * 10) / 10;
  vals.sort((a, b) => a - b);
  const p10 = vals[Math.floor(vals.length * 0.1)] ?? 0;
  const p90 = vals[Math.floor(vals.length * 0.9)] ?? predicted;
  const confidence =
    valid.length >= 15 ? "HIGH" : valid.length >= 5 ? "MEDIUM" : "LOW";
  return {
    predicted,
    range: [Math.round(p10 * 10) / 10, Math.round(p90 * 10) / 10],
    confidence,
  };
}

// ================================================================
// MAIN HANDLER
// ================================================================

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Per prompt 190: require authenticated user before any work
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;
    const user = auth.user;

    // Quota (prompt 247): one unit per request, consumed immediately before
    // the first paid Anthropic call. Never consumed when skip_ai is true.
    let aiQuotaResult: boolean | null = null;
    const ensureAiQuota = async (): Promise<boolean> => {
      if (aiQuotaResult === null) {
        const quotaClient = createClient(
          requireEnv("SUPABASE_URL"),
          requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
        );
        aiQuotaResult = await consumeAiQuota(quotaClient, user.id, "get-ai-advice-v2", 20);
      }
      return aiQuotaResult;
    };
    const quotaExceededResponse = () =>
      new Response(JSON.stringify({ error: AI_QUOTA_EXCEEDED_MESSAGE }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    // 306 S8/S9: a bad body is a 400, and every input is checked before any quota is taken.
    let reqBody: any;
    try { reqBody = await req.json(); } catch { reqBody = null; }
    if (!reqBody || typeof reqBody !== "object" || Array.isArray(reqBody)) {
      return new Response(
        JSON.stringify({ error: "body must be JSON" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const { user_id, debug, skip_ai, water_type_override, sections_only } = reqBody;
    // 264: sections_only = the computed sections with no Claude call, no quota and no saved query.
    // 331: a test login's chosen date and weather behave the same way; null for everyone else.
    const testInputs = await resolveTestInputs(
      createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY")), user.id, reqBody,
    );
    const sectionsOnly = sections_only === true || !!testInputs;
    const requestedDate = testInputs?.test_date ?? reqBody.target_date;

    if (!reqBody.venue_name || !requestedDate) {
      return new Response(
        JSON.stringify({ error: "Missing venue_name and target_date" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const checked = checkVenueAndDate(reqBody.venue_name, requestedDate, "venue_name", "target_date");
    if (!checked.ok) {
      return new Response(
        JSON.stringify({ error: checked.error }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const venue_name: string = checked.venue;
    const target_date: string = checked.date;
    // forecast_override is an admin's test tool; from anyone else it is ignored.
    const forecast_override = reqBody.forecast_override && typeof reqBody.forecast_override === "object"
      && (await isAdminEmail(user.email ?? ""))
      ? reqBody.forecast_override : undefined;
    // 331: the admin's override is the older tool and wins over test weather.
    const testForecast: Forecast | null = testInputs?.test_weather && !forecast_override
      ? testAdviceForecast(testInputs.test_weather) : null;
    const testMarker = testInputs
      ? { test_inputs: testInputsMarker(testInputs, target_date, !!testForecast) } : {};

    if (user_id && user_id !== user.id) {
      return forbiddenResponse("Forbidden — user_id mismatch", corsHeaders);
    }

    // ── Sentinel / Home pseudo-venue guard → archetype path ─────
    // Per prompt 146 §6: when the user picks the Home pseudo-venue from
    // VenueSearch we never resolve a real venue. Instead we aggregate
    // top flies/methods across all venues sharing the chosen water-type
    // archetype (river vs stillwater) over the last 90 days, then ask
    // the LLM to write generic-but-correct advice.
    const isHomeSentinel =
      venue_name === "__home__" ||
      venue_name.trim().toLowerCase() === "home";

    if (isHomeSentinel) {
      // 264: Home keeps its full path; it has no sections-only form. (331: a test login's Home
      // answer has the computed parts only, so the app does not fall back to a paid function.)
      if (sections_only === true) {
        return new Response(
          JSON.stringify({ error: "sections_only is not available for the Home pseudo-venue" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const wt = (water_type_override === "river" || water_type_override === "stillwater")
        ? water_type_override
        : null;

      if (!wt) {
        return new Response(
          JSON.stringify({
            error: "home_pseudo_venue",
            message: "We couldn't resolve this venue. Pick a real venue from search, or set Stillwater/River for archetype advice.",
            water_type_override: null,
          }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const supabaseArch = createClient(
        requireEnv("SUPABASE_URL"),
        requireEnv("SUPABASE_SERVICE_ROLE_KEY")
      );

      // river → 3,4,5,6,9 ; stillwater → 1,2,7,8 (water_types table, prompt 146 §6)
      const wtIds = wt === "river" ? [3, 4, 5, 6, 9] : [1, 2, 7, 8];
      const seasonArch = getSeason(target_date);

      // Pull venue names matching the archetype, then aggregate flies/methods
      // from reports_enriched within the last 90 days. Fall back to all-time
      // if the 90-day window is empty (e.g. winter / sparse data).
      const { data: archVenues } = await supabaseArch
        .from("venues_new")
        .select("name")
        .in("water_type_id", wtIds)
        .in("lifecycle", LISTED_LIFECYCLES) // 296
        .limit(5000);
      const archVenueNames = (archVenues ?? [])
        .map((v: any) => (v?.name ?? "").toLowerCase())
        .filter(Boolean);

      async function fetchArchReports(daysBack: number | null) {
        let q = supabaseArch
          .from("reports_enriched")
          .select("venue, date, flies, methods, rod_average")
          .not("flies", "is", null);
        if (daysBack !== null) {
          const cutoff = new Date(Date.now() - daysBack * 86400000)
            .toISOString().slice(0, 10);
          q = q.gte("date", cutoff);
        }
        const { data } = await q.limit(5000);
        return (data ?? []).filter((r: any) =>
          r?.venue && archVenueNames.includes(r.venue.toLowerCase())
        );
      }

      let archReports = await fetchArchReports(90);
      let windowUsed: "90d" | "all-time" = "90d";
      if (archReports.length < 5) {
        archReports = await fetchArchReports(null);
        windowUsed = "all-time";
      }

      const flyCounts: Record<string, number> = {};
      const methodCounts: Record<string, number> = {};
      const rodAvgs: number[] = [];
      for (const r of archReports) {
        for (const f of (r.flies ?? [])) {
          if (!f) continue;
          flyCounts[f] = (flyCounts[f] ?? 0) + 1;
        }
        for (const m of (r.methods ?? [])) {
          if (!m) continue;
          methodCounts[m] = (methodCounts[m] ?? 0) + 1;
        }
        if (typeof r.rod_average === "number") rodAvgs.push(r.rod_average);
      }

      const topFlies = Object.entries(flyCounts)
        .sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([name, n]) => ({ name, frequency: n }));
      const topMethods = Object.entries(methodCounts)
        .sort((a, b) => b[1] - a[1]).slice(0, 8)
        .map(([name, n]) => ({ name, frequency: n }));

      const totalCatches = rodAvgs.reduce((a, b) => a + b, 0);
      const archRodAvg = rodAvgs.length
        ? Math.round((totalCatches / rodAvgs.length) * 10) / 10
        : 0;

      // Fetch a quick weather snapshot for context (best-effort, no venue coords)
      const archForecast: Forecast = testForecast ?? {
        temp: 10, wind_speed_ms: 4, wind_speed_mph: 9,
        wind_dir: "W", precip_mm_hr: 0, pressure: 1013,
        humidity: 75, conditions: "no venue-specific forecast (archetype advice)",
        is_historical: true,
      };

      const fliesList = topFlies.length
        ? topFlies.map((f, i) => `${i + 1}. ${f.name} (${f.frequency} mentions)`).join("\n")
        : "No fly data available yet for this archetype.";
      const methodsList = topMethods.length
        ? topMethods.map((m, i) => `${i + 1}. ${m.name} (${m.frequency} mentions)`).join("\n")
        : "No method data available yet for this archetype.";

      const archPrompt = `You are an expert UK fly fishing advisor. The angler is fishing a generic ${wt === "river" ? "river" : "stillwater"} (no specific venue selected — they picked "Home" / practice mode) on ${target_date} (${seasonArch}).

Write generic-but-tactically-useful guidance for ${wt === "river" ? "river" : "stillwater"} fly fishing in ${seasonArch}, leaning on the data below. Be honest that this is archetype-level advice, not venue-specific.

## Archetype data (${windowUsed} window, ${archReports.length} reports across UK ${wt} venues)

Predicted rod average across the archetype: ${archRodAvg} fish

Top productive flies for this archetype:
${fliesList}

Top methods:
${methodsList}

## Instructions

Write three short sections:

**What to Expect** (1 paragraph)
Generic ${seasonArch} expectations for a ${wt}. Mention typical fish behaviour, water temps, hatches.

**What's Been Working** (2 paragraphs)
Tactical advice grounded in the top flies and methods above. Suggest sizes, leaders, presentation. Acknowledge this is archetype-level — actual venue conditions matter more.

**For You** (1 short paragraph)
Encourage the angler to pick a real venue once they're at the bank for tactical, weather-matched advice.

Use UK fly fishing terminology. Be conversational but concrete. Don't invent venue-specific detail.`;

      // The archetype path always calls Anthropic (it ignores skip_ai), so it always consumes.
      // 331: except with test inputs, which never call it.
      if (!testInputs && !(await ensureAiQuota())) return quotaExceededResponse();

      let archAdvice: string | null = testInputs ? null : "";
      let archAiSuccess = false;
      if (!testInputs) try {
        const result = await callAnthropic({
          messages: [{ role: "user", content: archPrompt }],
          maxTokens: 2048,
          temperature: 0.4,
        });
        archAdvice = result.text ?? "";
        if (archAdvice) archAiSuccess = true;
      } catch (e) {
        console.error("Archetype Anthropic call failed:", e);
      }

      if (!testInputs && !archAdvice) {
        archAdvice =
          `## What to Expect\nGeneric ${seasonArch} ${wt} guidance based on ${archReports.length} archetype reports.\n\n` +
          `## What's Been Working\nTop flies: ${topFlies.slice(0, 5).map(f => f.name).join(", ") || "no data yet"}.\n` +
          `Top methods: ${topMethods.slice(0, 3).map(m => m.name).join(", ") || "no data yet"}.\n\n` +
          `## For You\nPick a real venue once you're on the bank for tactical, weather-matched advice.`;
      }

      const archResponse = {
        advice: archAdvice,
        ai_generated: archAiSuccess,
        prediction: {
          rod_average: {
            predicted: archRodAvg,
            range: [0, archRodAvg ? Math.round(archRodAvg * 1.5 * 10) / 10 : 0],
            confidence: archReports.length >= 30 ? "MEDIUM" : "LOW",
          },
          methods: topMethods.map(m => ({ method: m.name, frequency: m.frequency, score: m.frequency })),
          flies: topFlies.map(f => ({ fly: f.name, frequency: f.frequency, score: f.frequency })),
          spots: [],
        },
        tactical: { session_count: 0, period_count: 0, techniques: [], flies: [], spots: [], catch_by_hour: {} },
        personal: { has_personal: false, message: "Archetype advice — log sessions for personalised guidance." },
        tier: "archetype" as const,
        season: seasonArch,
        reportCount: archReports.length,
        matchedReportCount: archReports.length,
        sessionCount: 0,
        queryId: null,
        weather: {
          temp: archForecast.temp,
          wind_speed: archForecast.wind_speed_mph,
          wind_dir: archForecast.wind_dir,
          conditions: archForecast.conditions,
          pressure: archForecast.pressure,
          humidity: archForecast.humidity,
          is_historical: archForecast.is_historical,
          ...(archForecast.source ? { source: archForecast.source } : {}),
        },
        confidence: {
          tier: "archetype" as const,
          water_type: wt,
          window: windowUsed,
          report_data: archReports.length >= 30 ? "medium" : archReports.length >= 5 ? "low" : "none",
          tactical_data: "none" as const,
          personal_data: "insufficient" as const,
        },
        model_info: {
          params_source: "archetype",
          data_quality: "archetype",
          character_notes: `Generic ${wt} archetype advice (no venue resolved).`,
        },
        archetype: {
          water_type: wt,
          water_type_ids: wtIds,
          window: windowUsed,
          venue_pool_size: archVenueNames.length,
        },
        ...testMarker,
      };

      // Save query record (best effort) — venue stored as the sentinel so
      // it's traceable in the queries log without violating any FK.
      if (user_id && !testInputs) {
        try {
          await supabaseArch.from("queries").insert({
            user_id,
            venue: `__home__:${wt}`,
            query_date: target_date,
            advice_text: archAdvice,
            weather_data: archResponse.weather,
          });
        } catch (qErr) {
          console.error("Failed to save archetype query:", qErr);
        }
      }

      console.log(
        `Archetype advice generated: wt=${wt}, reports=${archReports.length}, window=${windowUsed}, ai=${archAiSuccess}`
      );

      return new Response(JSON.stringify(archResponse), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY")
    );

    const season = getSeason(target_date);
    const targetWeek = getISOWeek(target_date);

    // ── Venue lookup (canonical venues_new, per prompt 189) ─────
    // venue_metadata is a 229-row legacy snapshot; venues_new (918 rows)
    // is what the picker reads. Using it eliminates the silent
    // degradation for ~75% of pickable venues.
    // 296: a listed venue, or a provisional one this angler asked for.
    const { data: venueRows } = await supabase
      .from("venues_new")
      .select("venue_id, name, latitude, longitude, water_type_id, level, river_name, lifecycle")
      .ilike("name", venue_name)
      .limit(10);
    const venue = await pickUsableVenue(supabase, venueRows as any[], user.id);

    const venueId = (venue as any)?.venue_id ?? null;

    // ── Prompt 237 — Unknown venue guard ───────────────────────
    // If the name doesn't resolve in venues_new AND this isn't the Home
    // sentinel (handled earlier), do NOT proceed to AI generation —
    // we'd produce a confident, authoritative card with no grounding.
    // Return a structured 422 with cheap fuzzy "did you mean…?" suggestions
    // (DB only, no Anthropic call on this path).
    if (!venueId) {
      const trimmed = venue_name.trim();
      const suggestionMap = new Map<string, { venue_id: string; name: string }>();

      // Prompt 240 — prefer trigram-similarity RPC so single-letter typos
      // (e.g. "Grafam Water" → "Grafham Water") still surface.
      try {
        const { data: trgmMatches, error: rpcErr } = await supabase.rpc(
          "suggest_venues",
          { q: trimmed, lim: 5 }
        );
        if (rpcErr) throw rpcErr;
        for (const m of (trgmMatches ?? []) as any[]) {
          if (!suggestionMap.has(m.venue_id)) {
            suggestionMap.set(m.venue_id, { venue_id: m.venue_id, name: m.name });
          }
        }
      } catch (e) {
        console.warn("suggest_venues RPC failed, falling back to ilike:", e);
        const firstWords = trimmed.split(/\s+/).slice(0, 2).join(" ");
        for (const term of [trimmed, firstWords].filter((t, i, arr) => t && arr.indexOf(t) === i)) {
          const { data: matches } = await supabase
            .from("venues_new")
            .select("venue_id, name")
            .in("lifecycle", LISTED_LIFECYCLES) // 296
            .ilike("name", `%${term}%`)
            .limit(5);
          for (const m of (matches ?? []) as any[]) {
            if (!suggestionMap.has(m.venue_id)) {
              suggestionMap.set(m.venue_id, { venue_id: m.venue_id, name: m.name });
            }
            if (suggestionMap.size >= 5) break;
          }
          if (suggestionMap.size >= 5) break;
        }
      }

      return new Response(
        JSON.stringify({
          error: "venue_not_found",
          message: "We couldn't find that venue. Pick one from search, or choose Home (River) / Home (Stillwater) for archetype advice.",
          submitted: venue_name,
          suggestions: Array.from(suggestionMap.values()).slice(0, 5),
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    // Prompt 207 — fetch baked venue slice (canonical advice corpus shared
    // with master/RN). When present, drives tactical grounding; when absent
    // (new venues, onboarding-in-flight), falls through to existing path.
    let venueSlice: any = null;
    let sliceBuiltAt: string | null = null;
    if (venueId) {
      const sliceRes = await supabase
        .from("venue_slices")
        .select("slice, slice_built_at")
        .eq("venue_id", venueId)
        .maybeSingle();
      venueSlice = (sliceRes.data as any)?.slice ?? null;
      sliceBuiltAt = (sliceRes.data as any)?.slice_built_at ?? null;
    }

    const lat = (venue as any)?.latitude ?? null;
    const lon = (venue as any)?.longitude ?? null;
    const venueWaterTypeId = (venue as any)?.water_type_id ?? null;
    const venueLevel = (venue as any)?.level ?? null;
    const venueRiverName = (venue as any)?.river_name ?? null;

    // ── Prediction params + venue profile ──────────────────────
    const [rodParams, fliesParams, methodsParams, spotsParams, venueProfile] =
      await Promise.all([
        getPredictionParams(supabase, venue_name, "rod_average"),
        getPredictionParams(supabase, venue_name, "flies"),
        getPredictionParams(supabase, venue_name, "methods"),
        getPredictionParams(supabase, venue_name, "spots"),
        getVenueProfile(supabase, venue_name),
      ]);

    const weekWindow = rodParams.week_window;

    // ── Step 1: Fetch weather forecast ─────────────────────────
    let forecast: Forecast;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const targetMs = new Date(target_date + "T12:00:00Z").getTime();
    const daysOut = Math.round((targetMs - today.getTime()) / 86400000);

    async function buildHistoricalForecast(): Promise<Forecast> {
      const { data: histReports } = await supabase
        .from("reports_enriched")
        .select("t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week, date")
        .eq("venue", venue_name);

      const seasonal = (histReports ?? []).filter((r: any) =>
        r.t_mean_week != null &&
        isWithinWeekWindow(r.date, targetWeek, weekWindow + 2)
      );

      if (seasonal.length === 0) {
        return {
          temp: 10, wind_speed_ms: 4, wind_speed_mph: 9,
          wind_dir: "W", precip_mm_hr: 0, pressure: 1013,
          humidity: 75, conditions: "no forecast available",
          is_historical: true,
        };
      }

      const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
      const temps = seasonal.map((r: any) => r.t_mean_week).filter(Boolean);
      const winds = seasonal.map((r: any) => r.wind_speed_mean_week).filter(Boolean);
      const pressures = seasonal.map((r: any) => r.pressure_mean_week).filter(Boolean);
      const humidities = seasonal.map((r: any) => r.humidity_mean_week).filter(Boolean);

      const avgWind = winds.length > 0 ? avg(winds) : 4;

      return {
        temp: temps.length > 0 ? Math.round(avg(temps) * 10) / 10 : 10,
        wind_speed_ms: avgWind,
        wind_speed_mph: Math.round(avgWind * 2.237 * 10) / 10,
        wind_dir: "W",
        precip_mm_hr: 0,
        pressure: pressures.length > 0 ? Math.round(avg(pressures)) : 1013,
        humidity: humidities.length > 0 ? Math.round(avg(humidities)) : 75,
        conditions: "historical average (no forecast available)",
        is_historical: true,
      };
    }

    // ── Override forecast for testing ─────────────────────────
    if (forecast_override) {
      const fo = forecast_override;
      const windMph = fo.wind_speed_mph ?? 10;
      forecast = {
        temp: fo.temp ?? 10,
        wind_speed_ms: windMph / 2.237,
        wind_speed_mph: windMph,
        wind_dir: fo.wind_dir ?? "W",
        precip_mm_hr: fo.precip_mm_3h != null ? fo.precip_mm_3h / 3 : (fo.precip_mm_hr ?? 0),
        pressure: fo.pressure ?? 1013,
        humidity: fo.humidity ?? 70,
        conditions: fo.conditions ?? "test override",
        is_historical: false,
      };
    } else if (testForecast) {
      forecast = testForecast;
    } else if (lat && lon && daysOut >= 0) {
      // 310: MET Norway through the shared cache. Today: the time step for now. A later day:
      // the step nearest midday there. A date MET has no step for gets the historical
      // average, never today's weather.
      const met = await getMet(supabase, Number(lat), Number(lon));
      const step = !met ? null : daysOut === 0
        ? (metStepAt(met.raw, Date.now(), 90 * 60_000) ?? metStepAt(met.raw, londonNoonMs(target_date), 6 * 3_600_000))
        : metStepAt(met.raw, londonNoonMs(target_date), 6 * 3_600_000);
      if (step && step.temp_c != null && step.wind_ms != null && step.pressure_hpa != null) {
        forecast = {
          temp: Math.round(step.temp_c * 10) / 10,
          wind_speed_ms: step.wind_ms,
          wind_speed_mph: Math.round(step.wind_ms * MS_TO_MPH * 10) / 10,
          wind_dir: degreesToCompass(step.wind_dir_deg ?? 0),
          precip_mm_hr: step.precip_mm_hr,
          pressure: Math.round(step.pressure_hpa),
          humidity: Math.round(step.humidity_pct ?? 75),
          conditions: step.conditions ?? "unknown",
          is_historical: false,
        };
      } else {
        forecast = await buildHistoricalForecast();
      }
    } else {
      forecast = await buildHistoricalForecast();
    }

    // ── Process 1+2: Report ranking ────────────────────────────
    const { data: allReports } = await supabase
      .from("reports_enriched")
      .select("venue, date, year, rod_average, methods, flies, best_spots, summary, t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week")
      .eq("venue", venue_name);

    const reports: ReportRow[] = (allReports ?? []).map((r: any) => ({
      venue: r.venue,
      date: r.date,
      year: r.year,
      rod_average: r.rod_average,
      methods: r.methods,
      flies: r.flies,
      best_spots: r.best_spots,
      summary: r.summary,
      t_mean_week: r.t_mean_week,
      wind_speed_mean_week: r.wind_speed_mean_week,
      precip_total_mm_week: r.precip_total_mm_week,
      pressure_mean_week: r.pressure_mean_week,
      humidity_mean_week: r.humidity_mean_week,
    }));

    const seasonalReports = reports.filter((r) =>
      isWithinWeekWindow(r.date, targetWeek, weekWindow)
    );

    // Compute combined weight (weather distance + recency)
    const weightedReports = seasonalReports.map((r) => {
      const wDist = weatherDistanceReport(forecast, r, rodParams);
      const wRecency = recencyWeight(r.date, target_date, rodParams.year_decay);
      const weight = (1 / (0.05 + wDist)) * wRecency;
      return { ...r, weight, _distance: wDist, _recency: wRecency };
    });

    // Sort by weight descending and take top N
    weightedReports.sort((a, b) => b.weight - a.weight);
    const topReports = weightedReports.slice(0, rodParams.top_n * 3);

    // Build debug candidates (sorted by distance for easier comparison)
    const debugCandidates = debug
      ? [...weightedReports]
          .sort((a, b) => a._distance - b._distance)
          .slice(0, rodParams.top_n)
          .map((r) => ({
            date: r.date,
            rod_average: r.rod_average,
            distance: Math.round(r._distance * 10000) / 10000,
            weight: Math.round(r.weight * 1000) / 1000,
            recency: Math.round(r._recency * 1000) / 1000,
            precip_mm_week: r.precip_total_mm_week,
            precip_cat: precipCatWeekly(r.precip_total_mm_week),
            precip_cat_name: PRECIP_CAT_NAMES[precipCatWeekly(r.precip_total_mm_week)],
            temp: r.t_mean_week,
            wind: r.wind_speed_mean_week,
          }))
      : null;

    const rodAvg = predictRodAverage(topReports);
    const rankedMethods = rankItems(topReports, "methods", methodsParams.top_n);
    const rankedFlies = rankItems(topReports, "flies", fliesParams.top_n);
    const rankedSpots = rankItems(topReports, "best_spots", spotsParams.top_n);

    // ── Process 3: Tactical (session periods) ──────────────────
    let tacticalOutput = {
      techniques: [] as any[],
      flies: [] as any[],
      spots: [] as any[],
      catch_by_hour: {} as Record<string, number>,
      session_count: 0,
      period_count: 0,
    };

    if (venueId) {
      const [summariesRes, anglerStatsRes] = await Promise.all([
        supabase
          .from("session_summaries")
          .select("user_id, session_date, total_fish, weather_periods, fishing_sessions!inner(shared_for_advice)")
          .eq("venue_id", venueId),
        supabase
          .from("angler_venue_stats")
          .select("user_id, general_ability")
          .eq("venue_id", venueId),
      ]);

      // 284: an angler who turned off "Use my diary to improve advice for everyone" is left out
      // of this shared section. The caller's own sessions still feed the caller's own advice.
      const { data: optedOutRows, error: optedOutErr } = await supabase
        .from("user_preferences")
        .select("user_id")
        .eq("share_diary_for_advice", false);
      // If the setting cannot be read, nobody else's diary is used (only the caller's own).
      if (optedOutErr) console.error("user_preferences read failed; shared diary section limited to the caller:", optedOutErr);
      const optedOut = new Set((optedOutRows ?? []).map((r: any) => r.user_id));
      const summaries = (summariesRes.data ?? []).filter(
        (s: any) => mayUseDiarySummary(s, user.id, optedOut, !!optedOutErr),
      );
      const abilityMap = new Map(
        (anglerStatsRes.data ?? []).map((a: any) => [a.user_id, a.general_ability ?? 1.0])
      );

      const seasonalSummaries = summaries.filter((s: any) =>
        isWithinWeekWindow(s.session_date, targetWeek, weekWindow)
      );

      const weightedPeriods: WeightedPeriod[] = [];

      for (const summary of seasonalSummaries) {
        const periods = summary.weather_periods || [];
        const ability = abilityMap.get(summary.user_id) ?? 1.0;
        const recency = recencyWeight(summary.session_date, target_date, 0.8);

        for (const period of periods) {
          const distance = weatherDistancePeriod(forecast, period.weather);
          const weight = (1 / (0.05 + distance)) * recency * ability;
          weightedPeriods.push({
            weather: period.weather,
            techniques: period.techniques || [],
            spots: period.spots || [],
            flies: period.flies || [],
            catches: period.catches || 0,
            catch_by_hour: period.catch_by_hour || {},
            weight,
          });
        }
      }

      weightedPeriods.sort((a, b) => b.weight - a.weight);
      const topPeriods = weightedPeriods.slice(0, 50);

      const techScores = new Map<string, { catches: number; minutes: number; weight: number }>();
      const flyScores = new Map<string, { catches: number; weight: number }>();
      const spotScores = new Map<string, { catches: number; weight: number }>();
      const hourScores = new Map<string, number>();

      for (const p of topPeriods) {
        for (const t of p.techniques) {
          const e = techScores.get(t.style) ?? { catches: 0, minutes: 0, weight: 0 };
          e.catches += (t.catches || 0) * p.weight;
          e.minutes += (t.minutes || 0) * p.weight;
          e.weight += p.weight;
          techScores.set(t.style, e);
        }
        for (const f of p.flies) {
          const e = flyScores.get(f.fly) ?? { catches: 0, weight: 0 };
          e.catches += (f.catches || 0) * p.weight;
          e.weight += p.weight;
          flyScores.set(f.fly, e);
        }
        for (const s of p.spots) {
          const e = spotScores.get(s.spot) ?? { catches: 0, weight: 0 };
          e.catches += (s.catches || 0) * p.weight;
          e.weight += p.weight;
          spotScores.set(s.spot, e);
        }
        for (const [hour, count] of Object.entries(p.catch_by_hour)) {
          hourScores.set(hour, (hourScores.get(hour) ?? 0) + (count as number) * p.weight);
        }
      }

      tacticalOutput = {
        techniques: Array.from(techScores.entries())
          .map(([style, d]) => ({
            technique: style,
            weighted_catches: Math.round(d.catches * 10) / 10,
            weighted_minutes: Math.round(d.minutes),
            score: Math.round(d.weight * 100) / 100,
          }))
          .sort((a, b) => b.weighted_catches - a.weighted_catches)
          .slice(0, 8),
        flies: Array.from(flyScores.entries())
          .map(([fly, d]) => ({
            fly,
            weighted_catches: Math.round(d.catches * 10) / 10,
            score: Math.round(d.weight * 100) / 100,
          }))
          .sort((a, b) => b.weighted_catches - a.weighted_catches)
          .slice(0, 10),
        spots: Array.from(spotScores.entries())
          .map(([spot, d]) => ({
            spot,
            weighted_catches: Math.round(d.catches * 10) / 10,
            score: Math.round(d.weight * 100) / 100,
          }))
          .sort((a, b) => b.weighted_catches - a.weighted_catches)
          .slice(0, 6),
        catch_by_hour: Object.fromEntries(
          Array.from(hourScores.entries())
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([h, v]) => [h, Math.round(v * 10) / 10])
        ),
        session_count: seasonalSummaries.length,
        period_count: topPeriods.length,
      };
    }

    // ── Process 4: Personal ────────────────────────────────────
    let personalOutput: any = { has_personal: false, message: null };

    if (user_id && venueId) {
      const { data: myStats } = await supabase
        .from("angler_venue_stats")
        .select("*")
        .eq("user_id", user_id)
        .eq("venue_id", venueId)
        .single();

      if (myStats && myStats.total_sessions >= 3) {
        personalOutput = {
          has_personal: true,
          general_ability: myStats.general_ability,
          total_sessions: myStats.total_sessions,
          total_fish: myStats.total_fish,
          catch_rate: myStats.catch_rate,
          fish_per_hour: myStats.fish_per_hour,
          technique_stats: myStats.technique_stats,
        };
      } else {
        personalOutput = {
          has_personal: false,
          total_sessions: myStats?.total_sessions ?? 0,
          message:
            "Log more sessions to unlock personalised advice (need 3+, have " +
            (myStats?.total_sessions ?? 0) + ")",
        };
      }
    }

    // ── Step 4: Build AI prompt ────────────────────────────────
    const dayOfWeek = new Date(target_date + "T00:00:00").toLocaleDateString(
      "en-GB", { weekday: "long" }
    );

    const reportMethodsList = rankedMethods.length > 0
      ? rankedMethods.map((m, i) => `${i + 1}. ${m.name} (score: ${m.score})`).join("\n")
      : "No data";
    const reportFliesList = rankedFlies.length > 0
      ? rankedFlies.map((f, i) => `${i + 1}. ${f.name} (score: ${f.score})`).join("\n")
      : "No data";
    const reportSpotsList = rankedSpots.length > 0
      ? rankedSpots.map((s, i) => `${i + 1}. ${s.name} (score: ${s.score})`).join("\n")
      : "No data";

    const tacticalTechList = tacticalOutput.techniques.length > 0
      ? tacticalOutput.techniques.map((t: any, i: number) =>
          `${i + 1}. ${t.technique} (catches: ${t.weighted_catches}, time: ${t.weighted_minutes}min)`
        ).join("\n")
      : "No diary data yet";
    const tacticalFlyList = tacticalOutput.flies.length > 0
      ? tacticalOutput.flies.map((f: any, i: number) =>
          `${i + 1}. ${f.fly} (catches: ${f.weighted_catches})`
        ).join("\n")
      : "No diary data yet";
    const tacticalSpotList = tacticalOutput.spots.length > 0
      ? tacticalOutput.spots.map((s: any, i: number) =>
          `${i + 1}. ${s.spot} (catches: ${s.weighted_catches})`
        ).join("\n")
      : "No diary data yet";

    const catchHourText = Object.keys(tacticalOutput.catch_by_hour).length > 0
      ? Object.entries(tacticalOutput.catch_by_hour)
          .map(([h, v]) => `${h}:00 = ${v}`)
          .join(", ")
      : "No data";

    let personalSection = "";
    if (personalOutput.has_personal) {
      const ability = personalOutput.general_ability ?? 1.0;
      const abilityDesc =
        ability > 1.2 ? "above average" :
        ability < 0.8 ? "below average" : "average";

      let techNotes = "";
      if (personalOutput.technique_stats && typeof personalOutput.technique_stats === "object") {
        const entries = Object.entries(personalOutput.technique_stats as Record<string, any>);
        techNotes = entries
          .slice(0, 5)
          .map(([style, stats]: [string, any]) =>
            `- ${style}: effectiveness ${stats.effectiveness?.toFixed(2) ?? "?"}, ` +
            `${stats.catches ?? 0} fish in ${stats.sessions ?? 0} sessions`
          )
          .join("\n");
      }

      personalSection = `Your performance at ${venue_name}:
- ${personalOutput.total_sessions} sessions, ${personalOutput.total_fish} fish total
- Catch rate: ${personalOutput.catch_rate} fish/session (${abilityDesc} for this venue)
- Fish per hour: ${personalOutput.fish_per_hour?.toFixed(2) ?? "?"}
${techNotes ? "Your technique effectiveness:\n" + techNotes : ""}

Provide personalised recommendations based on this angler's strengths and areas for improvement.`;
    } else {
      personalSection = personalOutput.message ||
        "No personal data — encourage logging sessions for personalised advice.";
    }

    const venueCharacter = venueProfile?.character_notes
      ? `\nVenue character: ${venueProfile.character_notes}`
      : "";

    // Per prompt 189 §2: branch terminology by river vs stillwater
    const isRiver = venueLevel === "river" || venueLevel === "beat" || venueLevel === "section"
      || (venueWaterTypeId !== null && [3, 4, 5, 6, 9].includes(venueWaterTypeId));
    const venueDescriptor = isRiver
      ? `UK river fly fishing${venueRiverName ? " (River " + venueRiverName + ")" : ""}`
      : `UK stillwater fly fishing`;
    const terminologyHint = isRiver
      ? `Use river fly fishing terminology: upstream nymph, French leader, duo / dry-dropper, Klink-and-dink, mend, swing, take, drift. Avoid stillwater-specific terms like buzzer, blob, washing line.`
      : `Use UK stillwater fly fishing terminology: buzzer, blob, washing line, figure-of-eight, midge tip, top-and-tail, hang, point fly.`;

    // Prompt 207 — baked slice section (canonical recommendation).
    const sliceSection = venueSlice ? (() => {
      const monthKey = String(new Date(target_date).getUTCMonth() + 1).padStart(2, "0");
      const monthly = venueSlice.monthly?.[monthKey] ?? {};
      const topFlies = (venueSlice.flies_ranked ?? []).slice(0, 12).map((f: any) =>
        `  - ${f.fly} (score ${f.total_score?.toFixed?.(1) ?? "?"}; ${f.general_rating ?? ""}; videos ${f.distinct_videos ?? 0})`
      ).join("\n");
      const topMethods = (venueSlice.methods_ranked ?? []).slice(0, 8).map((m: any) =>
        `  - ${m.method} (score ${m.yt_score?.toFixed?.(1) ?? "?"})`
      ).join("\n");
      const topSpots = (venueSlice.top_spots_from_reports ?? []).slice(0, 6).map((s: any) =>
        `  - ${s.name} (${s.mentions} mentions)`
      ).join("\n");
      const monthlyFlies = (monthly.top_flies ?? []).slice(0, 6).map((f: any) =>
        typeof f === "string" ? `  - ${f}` : `  - ${f.fly ?? f.name ?? JSON.stringify(f)}`
      ).join("\n");
      const monthlyHatches = (monthly.hatches ?? []).slice(0, 4).map((h: any) =>
        typeof h === "string" ? `  - ${h}` : `  - ${h.name ?? JSON.stringify(h)}`
      ).join("\n");
      const venueSpecific = (venueSlice.venue_specific_advice ?? []).slice(0, 3).map((a: any) =>
        typeof a === "string" ? `  - ${a}` : `  - ${a.text ?? JSON.stringify(a)}`
      ).join("\n");
      return `## Baked slice — canonical recommendation for ${venueSlice.venue?.name ?? venue_name}
This section is the canonical advice corpus that master and the RN app use.
It blends YouTube atoms (own + peer-cluster + archetype), reports_enriched,
wt_monthly_fly_advice, and species_hatch_calendar with the venue's
peer-cluster weights. Treat it as your primary source; the live-weather
sections below are adjustments on top.

Top flies overall:
${topFlies || "  (none)"}

Top methods overall:
${topMethods || "  (none)"}

Top spots from reports:
${topSpots || "  (none)"}

This month (${monthKey}) — top flies:
${monthlyFlies || "  (none)"}

This month — hatches:
${monthlyHatches || "  (none)"}

Venue-specific advice:
${venueSpecific || "  (none)"}
`;
    })() : "";

    const sliceSystemHint = venueSlice
      ? "\n\nA 'Baked slice' section is included for this venue. Treat its top flies, methods, and spots as your primary tactical recommendation. The other grounding sections (weighted reports, session-summary tactical, archetype baseline) are supporting evidence — use them to validate or weather-adjust the slice's recommendation, not to override it."
      : "";

    const aiPrompt = `You are an expert ${venueDescriptor} advisor. Generate practical advice for fishing at ${venue_name} on ${dayOfWeek} ${target_date} (${season}).${sliceSystemHint}

${sliceSection}

## Weather Forecast${forecast.is_historical ? " (historical average — no live forecast available)" : ""}
Temperature: ${forecast.temp}°C
Wind: ${forecast.wind_speed_mph}mph ${forecast.wind_dir}
Conditions: ${forecast.conditions}
Pressure: ${forecast.pressure}hPa
Humidity: ${forecast.humidity}%

## Fishery Report Intelligence
Based on ${topReports.length} weather-matched reports from ${reports.length} total for ${venue_name}:

Predicted rod average: ${rodAvg.predicted} fish (range ${rodAvg.range[0]}-${rodAvg.range[1]}, ${rodAvg.confidence} confidence)

Ranked methods:
${reportMethodsList}

Ranked flies:
${reportFliesList}

Best spots:
${reportSpotsList}
${venueCharacter}

## Diary Network Intelligence
Based on ${tacticalOutput.session_count} diary sessions (${tacticalOutput.period_count} weather-matched periods):

Effective techniques in similar conditions:
${tacticalTechList}

Productive flies:
${tacticalFlyList}

Best spots:
${tacticalSpotList}

Peak catch hours: ${catchHourText}

## Personal Performance
${personalSection}

## Instructions
Write advice in these sections:

**What to Expect** (1-2 paragraphs)
Combine weather with historical patterns. Predict fish behaviour and likely rod average. Be specific.

**What's Been Working** (2-3 paragraphs)
Tactical advice from diary data. Specific fly sizes, line choices, retrieve styles, spots. Explain WHY techniques work in these conditions. Reference catch-by-hour data for timing.

**For You** (1 paragraph)
${personalOutput.has_personal ? "Personalised adjustments based on their stats. What to lean into, what to try differently." : "Brief encouragement to log sessions for personalised advice in future."}

${terminologyHint} Be conversational but authoritative. Reference specific data points.`;

    // ── Step 5: Call AI ────────────────────────────────────────
    let adviceText: string | null = "";
    let aiSuccess = false;

    if (sectionsOnly) {
      // 264: no Claude call, no quota, no fallback text.
      adviceText = null;
    } else if (skip_ai) {
      // Skip AI for testing — return structured fallback only
      adviceText = `## What to Expect\nBased on ${topReports.length} reports for ${venue_name} in ${season}, the predicted rod average is ${rodAvg.predicted} fish (${rodAvg.confidence} confidence).\n\n`;
      adviceText += `Top methods: ${rankedMethods.slice(0, 3).map((m) => m.name).join(", ") || "none recorded"}.\n`;
      adviceText += `Top flies: ${rankedFlies.slice(0, 3).map((f) => f.name).join(", ") || "none recorded"}.\n\n`;
      adviceText += `[AI generation skipped — test mode]`;
    } else {
      if (!(await ensureAiQuota())) return quotaExceededResponse();
      try {
        const result = await callAnthropic({
          messages: [{ role: "user", content: aiPrompt }],
          maxTokens: 2048,
          temperature: 0.4,
        });
        adviceText = result.text ?? "";
        if (adviceText) aiSuccess = true;
      } catch (aiErr) {
        console.error("Anthropic call failed:", aiErr);
      }

      // Fallback if AI fails
      if (!adviceText) {
        adviceText = `## What to Expect\nBased on ${topReports.length} reports for ${venue_name} in ${season}, the predicted rod average is ${rodAvg.predicted} fish (${rodAvg.confidence} confidence). `;
        adviceText += `Top methods: ${rankedMethods.slice(0, 3).map((m) => m.name).join(", ") || "none recorded"}. `;
        adviceText += `Top flies: ${rankedFlies.slice(0, 3).map((f) => f.name).join(", ") || "none recorded"}.\n\n`;
        if (tacticalOutput.session_count > 0) {
          adviceText += `## What's Been Working\nDiary data from ${tacticalOutput.session_count} sessions shows: `;
          adviceText += tacticalOutput.techniques.slice(0, 3).map((t: any) => t.technique).join(", ") || "various techniques";
          adviceText += ".\n\n";
        }
        if (personalOutput.has_personal) {
          adviceText += `## For You\nYour catch rate at ${venue_name} is ${personalOutput.catch_rate} fish/session across ${personalOutput.total_sessions} sessions.\n`;
        } else {
          adviceText += `## For You\n${personalOutput.message || "Log sessions to unlock personalised advice."}\n`;
        }
      }
    }

    // ── Step 6: Save query record ──────────────────────────────
    let queryId = null;
    if (user_id && !sectionsOnly) { // 264: sections_only saves nothing
      try {
        const { data: qData } = await supabase
          .from("queries")
          .insert({
            user_id,
            venue: venue_name,
            query_date: target_date,
            advice_text: adviceText,
            weather_data: {
              temp: forecast.temp,
              windSpeed: forecast.wind_speed_mph,
              windDirection: forecast.wind_dir,
              conditions: forecast.conditions,
              pressure: forecast.pressure,
              humidity: forecast.humidity,
            },
          })
          .select("id")
          .single();
        queryId = qData?.id;
      } catch (qErr) {
        console.error("Failed to save query:", qErr);
      }
    }

    // ── Step 7: Return response ────────────────────────────────
    const response = {
      advice: adviceText,
      ai_generated: aiSuccess,
      prediction: {
        rod_average: rodAvg,
        methods: rankedMethods.map((m) => ({
          method: m.name, frequency: m.frequency, score: m.score,
        })),
        flies: rankedFlies.map((f) => ({
          fly: f.name, frequency: f.frequency, score: f.score,
        })),
        spots: rankedSpots.map((s) => ({
          spot: s.name, frequency: s.frequency, score: s.score,
        })),
      },
      tactical: tacticalOutput,
      personal: personalOutput,
      tier: "full" as const,
      season,
      reportCount: reports.length,
      matchedReportCount: topReports.length,
      sessionCount: tacticalOutput.session_count,
      queryId,
      weather: {
        temp: forecast.temp,
        wind_speed: forecast.wind_speed_mph,
        wind_dir: forecast.wind_dir,
        conditions: forecast.conditions,
        pressure: forecast.pressure,
        humidity: forecast.humidity,
        is_historical: forecast.is_historical,
        ...(forecast.source ? { source: forecast.source } : {}),
      },
      confidence: {
        report_data:
          topReports.length >= 20 ? "high" :
          topReports.length >= 8 ? "medium" : "low",
        tactical_data:
          tacticalOutput.period_count >= 20 ? "high" :
          tacticalOutput.period_count >= 5 ? "medium" :
          tacticalOutput.period_count > 0 ? "low" : "none",
        personal_data: personalOutput.has_personal ? "available" : "insufficient",
      },
      model_info: {
        params_source: rodParams.source,
        data_quality: venueProfile?.data_quality_flag ?? "unknown",
        character_notes: venueProfile?.character_notes ?? null,
      },
      // Prompt 207 — slice provenance for caller telemetry/dashboard.
      slice_used: !!venueSlice,
      slice_built_at: sliceBuiltAt,
      slice_top_flies: venueSlice
        ? (venueSlice.flies_ranked ?? []).slice(0, 5).map((f: any) => f.fly)
        : [],
      // Debug data (only included when debug=true)
      ...(debug ? {
        debug: {
          forecast_used: {
            temp: forecast.temp,
            wind_speed_ms: forecast.wind_speed_ms,
            wind_speed_mph: forecast.wind_speed_mph,
            wind_dir: forecast.wind_dir,
            precip_mm_hr: forecast.precip_mm_hr,
            precip_cat: precipCatHourly(forecast.precip_mm_hr),
            precip_cat_name: PRECIP_CAT_NAMES[precipCatHourly(forecast.precip_mm_hr)],
            pressure: forecast.pressure,
            humidity: forecast.humidity,
            is_historical: forecast.is_historical,
            source: forecast_override ? "override" : forecast.source ?? (forecast.is_historical ? "historical" : (daysOut <= 5 ? "owm_forecast" : "owm_current")),
          },
          params_used: {
            rod_average: { ...rodParams },
            flies: { ...fliesParams },
            methods: { ...methodsParams },
            spots: { ...spotsParams },
          },
          candidate_reports: debugCandidates,
          total_candidates_in_window: seasonalReports.length,
          total_reports_for_venue: reports.length,
          target_week: targetWeek,
          week_window: weekWindow,
        },
      } : {}),
      ...testMarker,
    };

    console.log(
      `Advice generated for ${venue_name} on ${target_date}: ` +
      `${topReports.length} reports, ${tacticalOutput.session_count} sessions, ` +
      `${tacticalOutput.period_count} periods, personal=${personalOutput.has_personal}`
    );

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    if (err instanceof TestInputError) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("get-ai-advice-v2 error:", err);
    return new Response(
      JSON.stringify({
        error: "Internal error", // 306 S9: the detail is in the log only
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
