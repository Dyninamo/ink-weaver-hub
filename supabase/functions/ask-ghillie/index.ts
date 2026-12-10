import { corsHeaders } from "../_shared/cors.ts";
import { pickUsableVenue } from "../_shared/venue_visibility.ts";
import { callAnthropic } from "../_shared/anthropic.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { consumeAiQuota, AI_QUOTA_EXCEEDED_MESSAGE } from "../_shared/ai_quota.ts";
import { capString, cleanWeatherSnapshot, GHILLIE_PROMPT_MAX, GHILLIE_SURFACES, VENUE_NAME_MAX } from "../_shared/ai_input.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

interface AskBody {
  question: string;
  surface?: "queries_tab" | "pre_session" | "mid_session" | "venue_detail";
  venue_id?: string | null;
  venue_name?: string | null;
  venue_type?: "stillwater" | "river" | null;
  session_id?: string | null;
  weather_snapshot?: Record<string, unknown> | null;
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
    // venue_id (or both null), same surface, still inside cached_until.
    // A hit costs no quota, no Anthropic call and inserts no row.
    {
      const norm = (q: unknown) => String(q ?? "").trim().toLowerCase();
      let cacheQuery = adminClient
        .from("user_queries")
        .select("query_id, question, answer_narrative, answer_chips, confidence, model, created_at")
        .eq("user_id", user.id)
        .eq("surface", surface)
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
        const hit = (cachedRows ?? []).find((r: any) => norm(r.question) === norm(question));
        if (hit) {
          return jsonResponse({
            query_id: (hit as any).query_id,
            narrative: (hit as any).answer_narrative,
            chips: (hit as any).answer_chips ?? [],
            confidence: (hit as any).confidence,
            model: (hit as any).model,
            created_at: (hit as any).created_at,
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

    // ─── Pull top patterns for (water_type, current month) ───────────────
    const monthIdx = new Date().getMonth() + 1; // 1..12
    interface GroundedFly {
      fly_name: string;
      fly_style: string | null;
      rank: number | null;
      importance: string | null;
      notes: string | null;
    }
    let groundedFlies: GroundedFly[] = [];

    if (waterTypeId) {
      const { data: flies } = await adminClient
        .from("wt_monthly_fly_advice")
        .select("fly_name, fly_style, rank, importance, notes")
        .eq("water_type_id", waterTypeId)
        .eq("month", monthIdx)
        .order("rank", { ascending: true })
        .order("importance", { ascending: true })
        .limit(10);
      groundedFlies = (flies as any[]) ?? [];
    }

    // Build a compact context block from weather + venue
    const ctxLines: string[] = [];
    if (venueName) ctxLines.push(`Venue: ${venueName}`);
    if (waterTypeLabel) ctxLines.push(`Water type: ${waterTypeLabel}`);
    if (weather) {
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
    const month = new Date().toLocaleString("en-GB", { month: "long" });
    ctxLines.push(`Month: ${month}`);

    const groundedListText = groundedFlies.length > 0
      ? `\n\nGROUND TRUTH — top patterns for ${waterTypeLabel ?? "this water"} in ${month}, ranked by curated importance:\n${
          groundedFlies.map((f) => {
            const styleNote = f.fly_style ? ` (${f.fly_style})` : "";
            const importanceNote = f.importance === "secondary" ? " — secondary" : "";
            const richNote = f.notes ? `\n   Note: ${f.notes}` : "";
            return `${f.rank ?? "?"}. ${f.fly_name}${styleNote}${importanceNote}${richNote}`;
          }).join("\n")
        }\n\nUse these as your PRIMARY recommendations, especially the top-ranked ones. Lean on the rank-1 pattern unless the angler's question explicitly steers elsewhere. The angler wants actionable tactical advice (size, presentation, line, retrieve), not invented fly names.`
      : "";

    const grounded = groundedFlies.length > 0;

    const groundingInstruction = grounded
      ? `\n\nWhen recommending flies, draw FROM THE GROUND TRUTH LIST above where possible. Lean on the rank-1 pattern unless the question explicitly steers elsewhere. If the question is genuinely off-topic (presentation, knots, not patterns), answer normally without citing flies.`
      : `\n\nWe have no curated fly data for this water-type and month. Be honest about that uncertainty: recommend conservative generalist patterns (e.g. Pheasant Tail Nymph, Klinkhammer, Cormorant) rather than confidently specific picks, and prefer presentation / method advice over fly names. Do not invent local hatch information.`;

    const systemPrompt = `You are "the Ghillie" — a calm, plain-spoken UK fly-fishing guide. Reply with two parts only:

1) NARRATIVE — 2-4 short sentences of practical advice. No fluff, no greetings.
2) CHIPS — 2-5 actionable chips as a JSON array. Each chip:
   { "category": "swap_in" | "change_line" | "retrieve" | "spot" | "method",
     "label": "<short imperative, max 5 words>",
     "detail": "<optional one-line reason, <80 chars>" }

For category "swap_in", you MUST also include a "fly_name" field naming the canonical fly pattern (use the exact name from the GROUND TRUTH list above where one matches — e.g. "Mayfly", "Pheasant Tail", "Klinkhammer", not a free-text label). Skip the swap_in chip if the recommendation doesn't map to a single named pattern.${groundedListText}${groundingInstruction}

Output ONLY this exact JSON shape (no markdown):
{"narrative": "...", "chips": [...], "confidence": "high"|"medium"|"low"}`;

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
        if (parsed.confidence === "low") {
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
        grounding: groundedFlies.length > 0 ? {
          water_type_id: waterTypeId,
          water_type: waterTypeLabel,
          month: monthIdx,
          fly_count: groundedFlies.length,
          source: "wt_monthly_fly_advice",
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
