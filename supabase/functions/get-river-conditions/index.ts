// Prompt 212 — server-side port of the master Wensum river-advice engine.
// Uses master venue_gauge decisions, otherwise legacy registry selection;
// fetches EA/NRW level+flow series + Open-Meteo precip,
// and returns a river_conditions projection for the PWA advice card.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { RIVER_USER_AGENT } from "../_shared/site.ts";
import { forecastDays, londonDate } from "../_shared/metno.ts";
import { getMet } from "../_shared/metno_fetch.ts";
import { isAutoMatch, keepMappedRow, gaugePlan, noReadingReason, resolveVenueByName, VENUE_NAME_MAX, type GaugeDecision, type NamedVenueRow } from "./mapping.ts";

import { resolveTestInputs, TestInputError } from "../_shared/test_inputs.ts";

import { gaugeBand, adviceBandOf, GAUGE_BAND_TEXT, type GaugeBand } from "./bands.ts";

const FETCH_TIMEOUT_MS = 15_000;
const MAX_CANDIDATES = 3;
const MAX_DISTANCE_KM = 30;
const MAX_MEASURES_PER_PARAM = 3;

type Json = Record<string, unknown>;

interface SeriesSummary {
  latest_value: number | null;
  latest_date: string | null;
  delta_7d: number | null;
  n_days: number;
  unit?: string;
}

// The Environment Agency API answers 403 to the Edge Runtime's default
// "Deno/2.1.4" user agent (prompt 254). Name ourselves on every request.
const USER_AGENT = RIVER_USER_AGENT;

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers = new Headers(init?.headers);
    if (!headers.has("User-Agent")) headers.set("User-Agent", USER_AGENT);
    return await fetch(url, { ...init, headers, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

function dKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const meanLat = ((lat1 + lat2) / 2) * Math.PI / 180;
  return Math.sqrt(dLat * dLat + (dLon * Math.cos(meanLat)) ** 2) * 111;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return isoDate(d);
}

// ---------- EA hydrology ----------
interface EAMeasure {
  "@id": string;
  parameter?: string;
  period?: number;
  unitName?: string;
  notation?: string;
}

// errored = a gauge request failed (non-OK HTTP or exception). A gauge that
// answers with no readings is NOT an error.
type SeriesResult = { level?: SeriesSummary; flow?: SeriesSummary; errored: boolean };

async function fetchEASeries(hydrologyId: string): Promise<SeriesResult> {
  const out: SeriesResult = { errored: false };
  let measures: EAMeasure[] = [];
  try {
    const r = await fetchWithTimeout(
      `https://environment.data.gov.uk/hydrology/id/stations/${encodeURIComponent(hydrologyId)}/measures.json`,
    );
    if (!r.ok) {
      console.warn("EA measures HTTP", r.status, hydrologyId);
      out.errored = true;
      return out;
    }
    const j = await r.json();
    measures = (j.items ?? []) as EAMeasure[];
  } catch (e) {
    console.warn("EA measures fetch failed", hydrologyId, String(e));
    out.errored = true;
    return out;
  }

  // Measures for one parameter, freshest first (prompt 251). EA's daily series
  // are "qualified" data published weeks late, so for the last 14 days they are
  // usually empty; the 15-minute instantaneous series is current. Daily max/min
  // are not a level or flow to trend on, so they are never used.
  const ordered = (param: "level" | "flow"): EAMeasure[] => {
    const candidates = measures.filter((m) => {
      if ((m.parameter ?? "").toLowerCase() !== param) return false;
      const id = (m["@id"] ?? "").toLowerCase();
      if (param === "level" && /gw|dipped|borehole|tidal/.test(id)) return false;
      if (/-(max|min)-86400-/.test(id)) return false;
      return true;
    });
    const rank = (m: EAMeasure): number => {
      const id = (m["@id"] ?? "").toLowerCase();
      if (id.includes("-i-900-") || m.period === 900) return 0;
      if (id.includes("-m-86400-")) return 1;
      if (m.period === 86400) return 2;
      return 3;
    };
    return [...candidates].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_MEASURES_PER_PARAM);
  };

  const minDate = daysAgo(14);
  for (const param of ["level", "flow"] as const) {
    for (const m of ordered(param)) {
      try {
        const url = `${m["@id"]}/readings.json?_limit=2000&min-date=${minDate}`;
        const r = await fetchWithTimeout(url);
        if (!r.ok) {
          console.warn("EA readings HTTP", r.status, m["@id"]);
          out.errored = true;
          continue; // next measure for this parameter
        }
        const j = await r.json();
        const items: { dateTime: string; value: number }[] = (j.items ?? [])
          .filter((it: { value: unknown }) => typeof it.value === "number");
        // bucket to daily mean
        const byDay = new Map<string, { sum: number; n: number }>();
        for (const it of items) {
          const day = it.dateTime.slice(0, 10);
          const cur = byDay.get(day) ?? { sum: 0, n: 0 };
          cur.sum += it.value;
          cur.n += 1;
          byDay.set(day, cur);
        }
        const series = [...byDay.entries()]
          .map(([d, v]) => ({ d, v: v.sum / v.n }))
          .sort((a, b) => (a.d < b.d ? -1 : 1));
        if (series.length === 0) continue; // empty is not an error: next measure
        const latest = series[series.length - 1];
        const sevenBack = series.length >= 8 ? series[series.length - 8].v : null;
        out[param] = {
          latest_value: latest.v,
          latest_date: latest.d,
          delta_7d: sevenBack !== null ? latest.v - sevenBack : null,
          n_days: series.length,
          unit: m.unitName ?? (param === "level" ? "m" : "m³/s"),
        };
        break; // this parameter is done
      } catch (e) {
        console.warn("EA readings fetch failed", m["@id"], String(e));
        out.errored = true;
      }
    }
  }
  return out;
}

// ---------- EA flood monitoring (live) ----------
// Prompt 256. Only river stage counts as a level: downstream stage, tidal level
// and groundwater are different things. Readings are bucketed to daily means,
// the same way fetchEASeries does it.
async function fetchFloodMonSeries(floodMonId: string): Promise<SeriesResult> {
  const out: SeriesResult = { errored: false };
  const since = `${daysAgo(14)}T00:00:00Z`;
  let items: { dateTime: string; value: unknown; measure: string }[] = [];
  try {
    const r = await fetchWithTimeout(
      `https://environment.data.gov.uk/flood-monitoring/id/stations/${encodeURIComponent(floodMonId)}/readings?_sorted&since=${since}&_limit=10000`,
    );
    if (!r.ok) {
      console.warn("EA flood-monitoring HTTP", r.status, floodMonId);
      out.errored = true;
      return out;
    }
    items = ((await r.json()).items ?? []);
  } catch (e) {
    console.warn("EA flood-monitoring fetch failed", floodMonId, String(e));
    out.errored = true;
    return out;
  }
  for (const param of ["level", "flow"] as const) {
    const isParam = (m: string) => param === "level"
      ? /-level-stage-/.test(m)
      : /-flow-/.test(m);
    // Prefer instantaneous ("-i-") readings over means when a station has both.
    const measures = [...new Set(items.map((it) => it.measure).filter(isParam))]
      .sort((a, b) => Number(!/-i-/.test(a)) - Number(!/-i-/.test(b)));
    const m = measures[0];
    if (!m) continue;
    const byDay = new Map<string, { sum: number; n: number }>();
    for (const it of items) {
      if (it.measure !== m || typeof it.value !== "number") continue;
      const day = it.dateTime.slice(0, 10);
      const cur = byDay.get(day) ?? { sum: 0, n: 0 };
      cur.sum += it.value;
      cur.n += 1;
      byDay.set(day, cur);
    }
    const series = [...byDay.entries()]
      .map(([d, v]) => ({ d, v: v.sum / v.n }))
      .sort((a, b) => (a.d < b.d ? -1 : 1));
    if (series.length === 0) continue;
    const latest = series[series.length - 1];
    const sevenBack = series.length >= 8 ? series[series.length - 8].v : null;
    out[param] = {
      latest_value: latest.v,
      latest_date: latest.d,
      delta_7d: sevenBack !== null ? latest.v - sevenBack : null,
      n_days: series.length,
      unit: param === "level" ? "m" : "m³/s",
    };
  }
  return out;
}

// Prompt 256: hydrology first; the live API fills a parameter that is missing or stale.
async function fetchEAWithLiveFallback(
  hydrologyId: string | null,
  floodMonId: string | null,
): Promise<SeriesResult & { feed: "ea_hydrology" | "ea_flood_monitoring" }> {
  const hyd = hydrologyId ? await fetchEASeries(hydrologyId) : { errored: false } as SeriesResult;
  const yesterday = daysAgo(1);
  const stale = (s?: SeriesSummary) => !s || !s.latest_date || s.latest_date < yesterday;
  if (!floodMonId || (!stale(hyd.level) && !stale(hyd.flow))) {
    return { ...hyd, feed: "ea_hydrology" };
  }
  const live = await fetchFloodMonSeries(floodMonId);
  const newer = (a?: SeriesSummary, b?: SeriesSummary) =>
    b && (!a || (b.latest_date ?? "") > (a.latest_date ?? "")) ? b : a;
  const level = newer(hyd.level, live.level);
  const flow = newer(hyd.flow, live.flow);
  const usedLive = (level && level === live.level) || (flow && flow === live.flow);
  return {
    level,
    flow,
    // Errored only if nothing came back from either API.
    errored: !(level || flow) && (hyd.errored || live.errored),
    feed: usedLive ? "ea_flood_monitoring" : "ea_hydrology",
  };
}

// ---------- NRW ----------
async function fetchNRWSeries(
  parameterIds: Record<string, number | string> | null,
): Promise<SeriesResult> {
  const out: SeriesResult = { errored: false };
  if (!parameterIds) return out;
  const from = daysAgo(14);
  const to = daysAgo(0);
  for (const param of ["level", "flow"] as const) {
    const pid = parameterIds[param];
    if (pid === undefined || pid === null) continue;
    try {
      const url = `https://rivers-and-seas.naturalresources.wales/graph/getdata?parameterId=${encodeURIComponent(String(pid))}&from=${from}&to=${to}`;
      const r = await fetchWithTimeout(url, { headers: { "X-Requested-With": "XMLHttpRequest" } });
      if (!r.ok) {
        console.warn("NRW HTTP", r.status, pid);
        out.errored = true;
        continue;
      }
      const j = await r.json();
      // Format varies; defensively look for array of {dateTime|x, value|y}
      const rawArr: unknown = Array.isArray(j) ? j : (j.data ?? j.values ?? j.items ?? []);
      const points: { dateTime: string; value: number }[] = [];
      if (Array.isArray(rawArr)) {
        for (const it of rawArr as Json[]) {
          const dt = (it.dateTime ?? it.x ?? it.date ?? it.timestamp) as string | number | undefined;
          const v = (it.value ?? it.y ?? it.val) as number | undefined;
          if (dt === undefined || typeof v !== "number") continue;
          const dtStr = typeof dt === "number" ? new Date(dt).toISOString() : String(dt);
          points.push({ dateTime: dtStr, value: v });
        }
      }
      if (points.length === 0) continue;
      const byDay = new Map<string, { sum: number; n: number }>();
      for (const it of points) {
        const day = it.dateTime.slice(0, 10);
        const cur = byDay.get(day) ?? { sum: 0, n: 0 };
        cur.sum += it.value;
        cur.n += 1;
        byDay.set(day, cur);
      }
      const series = [...byDay.entries()]
        .map(([d, v]) => ({ d, v: v.sum / v.n }))
        .sort((a, b) => (a.d < b.d ? -1 : 1));
      if (series.length === 0) continue;
      const latest = series[series.length - 1];
      const sevenBack = series.length >= 8 ? series[series.length - 8].v : null;
      out[param] = {
        latest_value: latest.v,
        latest_date: latest.d,
        delta_7d: sevenBack !== null ? latest.v - sevenBack : null,
        n_days: series.length,
        unit: param === "level" ? "m" : "m³/s",
      };
    } catch (e) {
      console.warn("NRW fetch failed", pid, String(e));
      out.errored = true;
    }
  }
  return out;
}

// ---------- Rain: past week from Open-Meteo, the days ahead from MET Norway (310) ----------
async function fetchPrecip(
  // deno-lint-ignore no-explicit-any
  admin: any,
  lat: number,
  lon: number,
  targetDate: string,
): Promise<{ recent_rain_mm_7d: number | null; days_since_rain: number | null; forecast_rain_mm_ahead: number | null }> {
  const today = isoDate(new Date());
  let recent: number | null = null;
  let daysSince: number | null = null;
  try {
    // OPEN_METEO_PAST: until ERA5 (January)
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_sum&start_date=${daysAgo(7)}&end_date=${today}&timezone=Europe%2FLondon`;
    const r = await fetchWithTimeout(url);
    if (!r.ok) {
      console.warn("Open-Meteo HTTP", r.status);
    } else {
      const j = await r.json();
      const days: string[] = j?.daily?.time ?? [];
      const precs: number[] = j?.daily?.precipitation_sum ?? [];
      let lastRainIdx: number | null = null;
      recent = 0;
      for (let i = 0; i < days.length; i++) {
        recent += precs[i] ?? 0;
        if ((precs[i] ?? 0) >= 2.0) lastRainIdx = i;
      }
      daysSince = lastRainIdx !== null && days.length ? days.length - 1 - lastRainIdx : null;
    }
  } catch (e) {
    console.warn("Open-Meteo fetch failed", String(e));
  }

  // 310: the rain forecast for the days after today, up to the target day, from MET Norway.
  let ahead: number | null = 0;
  if (targetDate > today) {
    const met = await getMet(admin, lat, lon);
    if (!met) {
      ahead = null;
    } else {
      const metDays = forecastDays(met.raw, londonDate(new Date().toISOString()));
      // A target past MET's last day has no total: a part-sum would read as a dry spell.
      ahead = metDays.some((d) => d.date === targetDate)
        ? Math.round(metDays.filter((d) => d.date > today && d.date <= targetDate)
            .reduce((sum, d) => sum + d.precip_mm, 0) * 10) / 10
        : null;
    }
  }
  return { recent_rain_mm_7d: recent, days_since_rain: daysSince, forecast_rain_mm_ahead: ahead };
}

// ---------- Inference ----------
// Mirrors FishingDiary/src/lib/riverInference.ts in the fishing-intelligence
// repo; its tests (__tests__/river_inference.test.ts) are the spec of record.
type Trend = "rising" | "falling" | "steady";
// Height/colour band: a PROXY from the last 7 days' rain, not a measurement.
// "unknown" when there is no rainfall figure — a missing figure is not a dry week.
type Band = "low" | "normal" | "high" | "unknown";

// A week's change in stage smaller than this (metres) is "steady".
const LEVEL_MOVE_M = 0.05;

// Flow is a ratio scale: a move is >10% of the current flow, above a small
// floor for sensor jitter. Level is NOT: stage is measured from an arbitrary
// datum (local gauge zero or mAOD), so it gets an absolute threshold.
function trendOf(delta7d: number | null, latest: number | null, kind: "level" | "flow"): Trend {
  if (delta7d === null || latest === null) return "steady";
  if (kind === "level") {
    if (delta7d > LEVEL_MOVE_M) return "rising";
    if (delta7d < -LEVEL_MOVE_M) return "falling";
    return "steady";
  }
  const scale = Math.max(Math.abs(latest), 0.05);
  const rel = delta7d / scale;
  if (delta7d > 0.02 && rel > 0.10) return "rising";
  if (delta7d < -0.02 && rel < -0.10) return "falling";
  return "steady";
}

// With no forecast figure there is nothing to project from: the gauge's own
// trend stands. A missing 7-day figure is likewise not a dry week.
// horizonDays = whole days from today to the target day (prompt 251). At 0 the
// forecast total is 0 by construction, not a dry forecast: the gauge is the
// answer. A rise with nothing more forecast passes its peak, so over a period
// ahead it projects recession, not "steady".
function project(
  current: Trend,
  ahead: number | null,
  recent: number | null,
  horizonDays: number,
): Trend | "spate risk" {
  if (horizonDays <= 0) return current;
  if (ahead === null) return current;
  if (ahead >= 25) return "spate risk";
  if (ahead >= 10) return "rising";
  if (ahead < 3) {
    if (current === "falling" || current === "rising" || (recent !== null && recent < 5)) return "falling";
    return "steady";
  }
  return current;
}

function bandOf(recent: number | null): Band {
  if (recent === null) return "unknown";
  if (recent < 5) return "low";
  if (recent < 20) return "normal";
  return "high";
}

const BAND_TEXT: Record<Band, string> = {
  low: "likely low and clear",
  normal: "likely near normal, carrying some colour",
  high: "likely up and coloured",
  unknown: "height and colour unknown (no rainfall data)",
};

function stateLabel(
  projected: Trend | "spate risk",
  recent: number | null,
  daysSinceRain: number | null,
  gauge: GaugeBand | null,
): string {
  const motion = projected === "spate risk"
    ? "heavy rain forecast — spate likely"
    : projected === "rising"
      ? "rising over the period"
      : projected === "falling"
        ? "continued recession"
        : "holding steady";
  let s = `${gauge ? GAUGE_BAND_TEXT[gauge] : BAND_TEXT[bandOf(recent)]}, ${motion}`;
  if (projected === "falling" && daysSinceRain !== null && daysSinceRain >= 5) {
    s += " (no significant rain in 5+ days)";
  }
  return s;
}

// Keyed on the band AND the projected motion together.
function adviceFor(projected: Trend | "spate risk", recent: number | null, gauge: GaugeBand | null): string {
  const band: Band = gauge ? adviceBandOf(gauge) : bandOf(recent);
  if (projected === "spate risk") {
    return "Expect rising, coloured water. Fish heavier/weighted nymphs tight to the margins and slacker water; hold off the main flow until it drops and clears. Watch a gauge before travelling.";
  }
  if (projected === "rising") {
    if (band === "low") {
      return "A lift on low water. The first of a rise sometimes switches fish on, but not reliably. Go up a hook size and add weight as colour comes in, working the inside of bends and crease lines.";
    }
    if (band === "high") {
      return "Already up and still rising. Fish the margins, slacks and the inside of bends with weighted, bigger/darker patterns, or wait for it to turn; watch a gauge before travelling.";
    }
    return "Water lifting and colouring. Go up a hook size or add weight, fish bigger/darker patterns and the inside of bends and crease lines where fish hold out of the push.";
  }
  if (projected === "falling") {
    if (band === "low") {
      return "Low, clear, dropping water — fish will be spooky. Drop tippet diameter, lengthen leaders, fish smaller dries/nymphs and a careful upstream approach; best at dawn/dusk and in broken/oxygenated water.";
    }
    if (band === "high") {
      return "Up and coloured but dropping — a river fining down: improving, but not at its best until it nears its normal height. Start with larger/darker patterns and stouter tippet in the edges, tails and slacker water, and scale down as it clears.";
    }
    if (band === "normal") {
      return "Dropping back and clearing from a modest rise — fishable, and improving as it nears its normal height. Standard tactics, scaling fly size and tippet down as the colour goes.";
    }
    return "Level dropping, but with no rainfall figure the height and colour are a guess — judge it on the bank: if it is thin and clear, go fine and far off; if it is still carrying colour, bigger/darker patterns in the edges.";
  }
  // steady
  if (band === "low") {
    return "Low, clear and holding — fish will be spooky. Drop tippet diameter, lengthen leaders, fish smaller dries/nymphs and a careful upstream approach; best at dawn/dusk and in broken/oxygenated water.";
  }
  if (band === "high") {
    return "Holding up and coloured. Weighted nymphs and bigger/darker patterns in the margins, slacks and inside bends until it starts to drop.";
  }
  if (band === "unknown") {
    return "Level steady. No rainfall figure, so judge the colour on the bank; otherwise standard tactics — match the hatch with dries when fish are looking up, a light nymph through the runs when they are not.";
  }
  return "Settled, near-normal levels. Standard tactics — match the hatch with dries when fish are looking up, otherwise a light nymph through the runs.";
}

// ---------- Handler ----------
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req, corsHeaders);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const venue_id = body.venue_id == null ? "" : String(body.venue_id).trim().slice(0, 64);
    const venue_name = String(body.venue_name ?? "").trim();
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    let date = String(body.date ?? isoDate(new Date()));
    const river_hint = String(body.river_hint ?? venue_name.replace(/^River\s+/i, "")).trim();

    if (venue_name.length > VENUE_NAME_MAX || river_hint.length > VENUE_NAME_MAX) {
      return new Response(
        JSON.stringify({ error: "venue_name too long" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!venue_name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return new Response(
        JSON.stringify({ error: "venue_name, lat, lon required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    );

    const testInputs = await resolveTestInputs(supabase, auth.user.id, body);
    date = testInputs?.test_date ?? date;

    // Catalogue lookups keep the caller's venue visibility (including hidden test waters).
    const venueReader = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { global: { headers: { Authorization: req.headers.get("Authorization")! } }, auth: { persistSession: false, autoRefreshToken: false } },
    );
    // 321: master's gauge decision (venue_gauge), by venue_id when the caller sends it, else by name.
    let venueId = venue_id;
    if (!venueId) {
      const { data: named, error: namedErr } = await venueReader
        .from("venues_new").select("venue_id, lifecycle, latitude, longitude").eq("name", venue_name).limit(20);
      if (namedErr) console.warn("venues_new lookup failed", namedErr.message);
      venueId = resolveVenueByName(named as NamedVenueRow[] | null, lat, lon)?.venue_id ?? "";
    }
    // 330: use the existing inference functions, before any gauge or rain fetch.
    if (testInputs?.test_river) {
      const r = testInputs.test_river;
      let chalk = false;
      if (venueId) {
        const { data: facts } = await venueReader.from("venue_plan_facts").select("kind").eq("venue_id", venueId).maybeSingle();
        chalk = facts?.kind === "river_chalk";
      }
      const raw = project(r.trend, r.forecast_rain_mm_ahead, r.recent_rain_mm_7d, r.horizon_days);
      const projected = chalk && raw === "spate risk" ? "rising" : raw;
      return new Response(JSON.stringify({ river_conditions: {
        station: { label: "TEST", river: null, distance_km: 0, source: "test", feed: null },
        recent_rain_mm_7d: r.recent_rain_mm_7d, days_since_rain: r.days_since_rain,
        forecast_rain_mm_ahead: r.forecast_rain_mm_ahead,
        projected_trend: projected,
        state_label: stateLabel(projected, r.recent_rain_mm_7d, r.days_since_rain, r.gauge_band),
        advice: adviceFor(projected, r.recent_rain_mm_7d, r.gauge_band),
        band: r.gauge_band, band_source: "test", gauge_source: "test",
      } }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    let decision: GaugeDecision | null = null;
    if (venueId) {
      const { data: vg, error: vgErr } = await venueReader
        .from("venue_gauge").select("status, station_id").eq("venue_id", venueId).maybeSingle();
      if (vgErr) console.warn("venue_gauge read failed", vgErr.message);
      decision = (vg as GaugeDecision | null) ?? null;
    }
    const plan = gaugePlan(decision);
    if (plan.kind === "none") {
      return new Response(
        JSON.stringify({ river_conditions: null, unavailable_reason: "no_gauge", gauge_source: "venue_gauge" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }


    // 1a. Existing mapping
    const candidates: Array<{ station_id: string; distance_km: number; match_type: string; persist: boolean }> = [];
    const { data: mapped } = plan.kind === "legacy" ? await supabase
      .from("venue_station_map")
      .select("station_id, distance_km, match_type")
      .eq("venue_name", venue_name)
      .eq("data_type", "level_flow")
      .maybeSingle() : { data: null };


    // 1b. If nothing (or to add fallbacks), pull nearest from registry.
    // We always load nearby candidates so we can fall through dormant gauges.
    // Only gauges inside a box around the venue (prompt 254). Without it the
    // query returned an arbitrary 1,000 of ~6,700 gauges (the PostgREST row
    // cap), so many venues never saw their nearest one. The exact 30 km test
    // below still applies; the box only has to contain the circle.
    const latPad = MAX_DISTANCE_KM / 111;
    const lonPad = MAX_DISTANCE_KM / (111 * Math.max(Math.cos(lat * Math.PI / 180), 0.2));
    const { data: registry, error: registryErr } = await supabase
      .from("station_registry")
      .select("station_id, source, hydrology_id, flood_mon_id, nrw_station_id, nrw_parameter_ids, river_name, latitude, longitude, has_level, has_flow, station_name, status")
      .or("has_level.eq.true,has_flow.eq.true")
      .gte("latitude", lat - latPad)
      .lte("latitude", lat + latPad)
      .gte("longitude", lon - lonPad)
      .lte("longitude", lon + lonPad);
    if (registryErr) console.warn("station_registry lookup failed", registryErr.message);

    const ranked = (registry ?? [])
      .filter((s: Json) => (s.status ?? "") !== "closed")
      .map((s: Json) => ({
        ...s,
        _dist: dKm(lat, lon, s.latitude as number, s.longitude as number),
      }))
      .filter((s) => s._dist <= MAX_DISTANCE_KM)
      .sort((a, b) => {
        const aSame = river_hint && a.river_name && String(a.river_name).toLowerCase().includes(river_hint.toLowerCase()) ? 0 : 1;
        const bSame = river_hint && b.river_name && String(b.river_name).toLowerCase().includes(river_hint.toLowerCase()) ? 0 : 1;
        if (aSame !== bSame) return aSame - bSame;
        return a._dist - b._dist;
      });

    // The registry lists some gauges twice under different station_ids
    // (prompt 254). One candidate slot per physical gauge.
    const gaugeKey = (s: Json) =>
      `${s.source}:${s.hydrology_id ?? s.nrw_station_id ?? s.station_id}`;
    const seenGauges = new Set<string>();
    const rankedUnique = ranked.filter((s) => {
      const k = gaugeKey(s);
      if (seenGauges.has(k)) return false;
      seenGauges.add(k);
      return true;
    });

    if (plan.kind === "only") {
      const r = (registry ?? []).find((x: Json) => x.station_id === plan.station_id);
      candidates.push({
        station_id: plan.station_id,
        distance_km: r ? dKm(lat, lon, r.latitude as number, r.longitude as number) : 0,
        match_type: "venue_gauge",
        persist: false,
      });
    }

    if (plan.kind === "legacy") {
      // 306 S6: a row a request discovered (*_auto) is used only when its gauge is within
      // MAX_DISTANCE_KM of this request's position; master's rows are used as they are.
      if (mapped?.station_id) {
        const near = (registry ?? []).find((x: Json) => x.station_id === mapped.station_id);
        const gaugeKm = near ? dKm(lat, lon, near.latitude as number, near.longitude as number) : null;
        if (keepMappedRow(mapped.match_type, gaugeKm, MAX_DISTANCE_KM)) {
          candidates.push({
            station_id: mapped.station_id,
            distance_km: isAutoMatch(mapped.match_type) && gaugeKm != null ? gaugeKm : (mapped.distance_km ?? 0),
            match_type: mapped.match_type ?? "mapped",
            persist: false,
          });
        }
      }

      if (candidates.length === 0) {
        if (rankedUnique.length === 0) {
          return new Response(
            JSON.stringify({ river_conditions: null, unavailable_reason: "no_gauge", gauge_source: "legacy" }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
        const top = rankedUnique[0];
        const sameRiver = river_hint && top.river_name &&
          String(top.river_name).toLowerCase().includes(river_hint.toLowerCase());
        candidates.push({
          station_id: top.station_id as string,
          distance_km: top._dist,
          match_type: sameRiver ? "same_river_auto" : "nearest_auto",
          persist: true,
        });
        // append fallbacks
        for (const s of rankedUnique.slice(1, MAX_CANDIDATES)) {
          candidates.push({
            station_id: s.station_id as string,
            distance_km: s._dist,
            match_type: "fallback",
            persist: false,
          });
        }
      } else {
        // mapped + add up to 2 nearby fallbacks (skip already-included id)
        const usedGauges = new Set(
          candidates.map((c) => {
            const r = (registry ?? []).find((x: Json) => x.station_id === c.station_id);
            return r ? gaugeKey(r) : `id:${c.station_id}`;
          }),
        );
        for (const s of rankedUnique) {
          if (candidates.length >= MAX_CANDIDATES) break;
          if (candidates.some((c) => c.station_id === s.station_id) || usedGauges.has(gaugeKey(s))) continue;
          usedGauges.add(gaugeKey(s));
          candidates.push({
            station_id: s.station_id as string,
            distance_km: s._dist,
            match_type: "fallback",
            persist: false,
          });
        }
      }

    }

    // 1c. Try candidates in order
    type RegistryRow = {
      station_id: string;
      source: string;
      hydrology_id: string | null;
      flood_mon_id: string | null;
      nrw_station_id: string | null;
      nrw_parameter_ids: Record<string, number | string> | null;
      river_name: string | null;
      latitude: number;
      longitude: number;
      station_name: string | null;
    };

    let chosen: { reg: RegistryRow; dist: number; match: string; persist: boolean; feed: "ea_hydrology" | "ea_flood_monitoring" | "nrw"; level?: SeriesSummary; flow?: SeriesSummary } | null = null;
    let anyErrored = false;

    for (const c of candidates.slice(0, MAX_CANDIDATES)) {
      const reg = (registry ?? []).find((r: Json) => r.station_id === c.station_id) as RegistryRow | undefined;
      if (!reg) {
        // fetch lazily if mapped to one not in our cached registry list (e.g. closed)
        const { data: one } = await supabase
          .from("station_registry")
          .select("station_id, source, hydrology_id, flood_mon_id, nrw_station_id, nrw_parameter_ids, river_name, latitude, longitude, station_name")
          .eq("station_id", c.station_id)
          .maybeSingle();
        if (!one) continue;
        const dist = dKm(lat, lon, one.latitude as number, one.longitude as number);
        const series = one.source === "NRW"
          ? { ...(await fetchNRWSeries(one.nrw_parameter_ids)), feed: "nrw" as const }
          : await fetchEAWithLiveFallback(one.hydrology_id, one.flood_mon_id);
        anyErrored = anyErrored || series.errored;
        if (series.level || series.flow) {
          chosen = { reg: one as RegistryRow, dist, match: c.match_type, persist: c.persist, feed: series.feed, level: series.level, flow: series.flow };
          break;
        }
        continue;
      }
      const series = reg.source === "NRW"
        ? { ...(await fetchNRWSeries(reg.nrw_parameter_ids)), feed: "nrw" as const }
        : await fetchEAWithLiveFallback(reg.hydrology_id, reg.flood_mon_id);
      anyErrored = anyErrored || series.errored;
      if (series.level || series.flow) {
        chosen = { reg, dist: c.distance_km, match: c.match_type, persist: c.persist, feed: series.feed, level: series.level, flow: series.flow };
        break;
      }
    }

    if (!chosen) {
      if (plan.kind === "only") console.warn("venue_gauge: mapped gauge gave no reading", plan.station_id);
      return new Response(
        JSON.stringify({ river_conditions: null, unavailable_reason: noReadingReason(plan, anyErrored), gauge_source: plan.kind === "only" ? "venue_gauge" : "legacy" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let chalk = false;
    if (venueId) {
      const { data: f, error: fErr } = await supabase.from("venue_plan_facts").select("kind").eq("venue_id", venueId).maybeSingle();
      if (fErr) console.warn("venue_plan_facts read failed", fErr.message);
      chalk = f?.kind === "river_chalk";
    }
    const { data: gbRow, error: gbErr } = await supabase.from("gauge_bands")
      .select("parameter, p25, p75, p90, p97").eq("station_id", chosen.reg.station_id).maybeSingle();
    if (gbErr) console.warn("gauge_bands read failed", gbErr.message);
    const gauge = gaugeBand(gbRow, chosen.level?.latest_value, chosen.flow?.latest_value, chalk);

    // 3. Precip
    const precip = await fetchPrecip(supabase, lat, lon, date);

    // 4. Inference — driver = flow if present else level
    const driver = chosen.flow ?? chosen.level ?? null;
    const driverKind: "level" | "flow" = chosen.flow ? "flow" : "level";
    const current = driver
      ? trendOf(driver.delta_7d, driver.latest_value, driverKind)
      : "steady";
    const todayIso = isoDate(new Date());
    const horizonDays = date > todayIso
      ? Math.round((Date.parse(date) - Date.parse(todayIso)) / 86_400_000)
      : 0;
    const projectedRaw = project(current, precip.forecast_rain_mm_ahead, precip.recent_rain_mm_7d, horizonDays);
    const projected = chalk && projectedRaw === "spate risk" ? "rising" : projectedRaw;
    const label = stateLabel(projected, precip.recent_rain_mm_7d, precip.days_since_rain, gauge);
    const advice = adviceFor(projected, precip.recent_rain_mm_7d, gauge);

    const out: Json = {
      station: {
        label: chosen.reg.station_name ?? chosen.reg.station_id,
        river: chosen.reg.river_name,
        distance_km: Number(chosen.dist.toFixed(2)),
        source: chosen.reg.source,
        feed: chosen.feed, // prompt 256
      },
      ...(chosen.level && {
        level: {
          latest: chosen.level.latest_value,
          latest_date: chosen.level.latest_date, // prompt 258: "YYYY-MM-DD", the day of the latest reading
          unit: chosen.level.unit ?? "m",
          delta_7d: chosen.level.delta_7d,
          trend: trendOf(chosen.level.delta_7d, chosen.level.latest_value, "level"),
        },
      }),
      ...(chosen.flow && {
        flow: {
          latest: chosen.flow.latest_value,
          latest_date: chosen.flow.latest_date, // prompt 258
          unit: chosen.flow.unit ?? "m³/s",
          delta_7d: chosen.flow.delta_7d,
          trend: trendOf(chosen.flow.delta_7d, chosen.flow.latest_value, "flow"),
        },
      }),
      recent_rain_mm_7d: precip.recent_rain_mm_7d,
      days_since_rain: precip.days_since_rain,
      forecast_rain_mm_ahead: precip.forecast_rain_mm_ahead,
      projected_trend: projected,
      state_label: label,
      advice,
    };

    return new Response(
      JSON.stringify({ river_conditions: { ...out, band: gauge ?? bandOf(precip.recent_rain_mm_7d), band_source: gauge ? "gauge" : "rain", gauge_source: plan.kind === "only" ? "venue_gauge" : "legacy" } }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    if (err instanceof TestInputError) return new Response(JSON.stringify({ error: err.message }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error("get-river-conditions error", err);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
