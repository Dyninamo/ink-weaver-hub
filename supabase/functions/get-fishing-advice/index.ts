import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { getPredictionParams, getVenueProfile } from "../_shared/prediction-params.ts";
import type { PredictionParams } from "../_shared/prediction-params.ts";
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser, forbiddenResponse } from "../_shared/user_auth.ts";
import { consumeAiQuota, AI_QUOTA_EXCEEDED_MESSAGE } from "../_shared/ai_quota.ts";
import { checkVenueAndDate } from "../_shared/ai_input.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

function getSeason(dateStr: string): string {
  const month = new Date(dateStr).getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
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
  is_personal?: boolean;
}

function daysBetween(a: string, b: string): number {
  return Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 86400000);
}

function recencyWeight(reportDate: string, targetDate: string, yearDecay: number, isPersonal: boolean): number {
  const PERSONAL_WEIGHT_BOOST = 1.5;
  const days = daysBetween(reportDate, targetDate);
  const decay = Math.pow(yearDecay, days / 365);
  return isPersonal ? decay * PERSONAL_WEIGHT_BOOST : decay;
}

function rankItems(reports: ReportRow[], field: 'methods' | 'flies' | 'best_spots', targetDate: string, params: PredictionParams): { name: string; frequency: number; score: number }[] {
  const scores = new Map<string, { freq: number; score: number }>();

  for (const r of reports) {
    const items = r[field];
    if (!items || !Array.isArray(items)) continue;
    const w = recencyWeight(r.date, targetDate, params.year_decay, r.is_personal ?? false);
    for (const item of items) {
      const name = String(item).trim();
      if (!name) continue;
      const existing = scores.get(name) ?? { freq: 0, score: 0 };
      existing.freq += 1;
      existing.score += w;
      scores.set(name, existing);
    }
  }

  return Array.from(scores.entries())
    .map(([name, { freq, score }]) => ({ name, frequency: freq, score: Math.round(score * 100) / 100 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, params.top_n);
}

function predictRodAverage(reports: ReportRow[], targetDate: string, params: PredictionParams): { predicted: number; range: [number, number]; confidence: 'HIGH' | 'MEDIUM' | 'LOW' } {
  const valid = reports.filter(r => r.rod_average != null && r.rod_average > 0);
  if (valid.length === 0) return { predicted: 0, range: [0, 0], confidence: 'LOW' };

  let totalWeight = 0;
  let weightedSum = 0;
  const values: number[] = [];

  for (const r of valid) {
    const w = recencyWeight(r.date, targetDate, params.year_decay, r.is_personal ?? false);
    weightedSum += r.rod_average! * w;
    totalWeight += w;
    values.push(r.rod_average!);
  }

  const predicted = Math.round((weightedSum / totalWeight) * 10) / 10;
  values.sort((a, b) => a - b);
  const p10 = values[Math.floor(values.length * 0.1)] ?? 0;
  const p90 = values[Math.floor(values.length * 0.9)] ?? predicted;

  const confidence = valid.length >= 15 ? 'HIGH' : valid.length >= 5 ? 'MEDIUM' : 'LOW';
  return { predicted, range: [Math.round(p10 * 10) / 10, Math.round(p90 * 10) / 10], confidence };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Per prompt 190: require authenticated user
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;
    const user = auth.user;

    // 306 S8/S9: a bad body is a 400; inputs are checked before the quota is taken.
    let reqBody: any;
    try { reqBody = await req.json(); } catch { reqBody = null; }
    if (!reqBody || typeof reqBody !== 'object' || Array.isArray(reqBody)) {
      return new Response(
        JSON.stringify({ error: 'body must be JSON' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const { venue, date, userId } = reqBody;
    // weatherData from the body is ignored: the PWA never sends it, and it went into the prompt.
    const weatherData = null;

    if (!venue || !date || !userId) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: venue, date, userId' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const checked = checkVenueAndDate(venue, date, 'venue', 'date');
    if (!checked.ok) {
      return new Response(
        JSON.stringify({ error: checked.error }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (userId !== user.id) {
      return forbiddenResponse('Forbidden — userId mismatch', corsHeaders);
    }

    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    );

    // Load prediction parameters from DB
    const [rodAvgParams, fliesParams, methodsParams, spotsParams, venueProfile] = await Promise.all([
      getPredictionParams(supabase, venue, 'rod_average'),
      getPredictionParams(supabase, venue, 'flies'),
      getPredictionParams(supabase, venue, 'methods'),
      getPredictionParams(supabase, venue, 'spots'),
      getVenueProfile(supabase, venue),
    ]);

    // 1. Fetch fishery reports for this venue
    const { data: fisheryReports, error: frError } = await supabase
      .from('reports_enriched')
      .select('venue, date, year, rod_average, methods, flies, best_spots, summary, t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week')
      .eq('venue', venue);

    if (frError) {
      console.error('reports_enriched query error:', frError);
      throw new Error('Failed to query fishing reports');
    }

    // 2. Fetch user's personal diary entries (via diary_as_reports view)
    const { data: diaryReports, error: drError } = await supabase
      .from('diary_as_reports')
      .select('venue, date, year, rod_average, methods, flies, best_spots, summary, t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week')
      .eq('venue', venue)
      .eq('user_id', userId);

    if (drError) {
      console.error('diary_as_reports query error:', drError);
    }

    // 3. Merge into unified report list
    const allReports: ReportRow[] = [
      ...(fisheryReports ?? []).map(r => ({
        venue: r.venue, date: r.date, year: r.year,
        rod_average: r.rod_average, methods: r.methods, flies: r.flies,
        best_spots: r.best_spots, summary: r.summary,
        t_mean_week: r.t_mean_week, wind_speed_mean_week: r.wind_speed_mean_week,
        precip_total_mm_week: r.precip_total_mm_week, pressure_mean_week: r.pressure_mean_week,
        humidity_mean_week: r.humidity_mean_week, is_personal: false,
      })),
      ...(diaryReports ?? []).map(r => ({
        venue: r.venue ?? venue, date: r.date ?? date, year: r.year,
        rod_average: r.rod_average, methods: r.methods as string[] | null,
        flies: r.flies as string[] | null, best_spots: r.best_spots as string[] | null,
        summary: r.summary, t_mean_week: r.t_mean_week,
        wind_speed_mean_week: r.wind_speed_mean_week, precip_total_mm_week: r.precip_total_mm_week,
        pressure_mean_week: r.pressure_mean_week, humidity_mean_week: r.humidity_mean_week,
        is_personal: true,
      })),
    ];

    const season = getSeason(date);
    const totalReports = allReports.length;
    const personalCount = allReports.filter(r => r.is_personal).length;

    // 4. Compute weighted predictions using DB params
    const rodAvg = predictRodAverage(allReports, date, rodAvgParams);
    const methods = rankItems(allReports, 'methods', date, methodsParams);
    const flies = rankItems(allReports, 'flies', date, fliesParams);
    const spots = rankItems(allReports, 'best_spots', date, spotsParams);

    // 5. Generate AI advice using Lovable AI Gateway
    const dataQualityNote = venueProfile?.data_quality_flag === 'insufficient'
      ? '\nNote: This venue has limited data — predictions may be less accurate.'
      : venueProfile?.data_quality_flag === 'limited'
      ? '\nNote: This venue has moderate data coverage.'
      : '';

    const characterContext = venueProfile?.character_notes
      ? `\nVenue character: ${venueProfile.character_notes}`
      : '';

    const aiPrompt = `You are a fly fishing expert. Generate personalised advice for fishing at ${venue} on ${date} (${season}).

Weather: ${weatherData ? JSON.stringify(weatherData) : 'not available'}

Based on ${totalReports} historical reports (${personalCount} personal diary entries):
- Predicted rod average: ${rodAvg.predicted} (range ${rodAvg.range[0]}-${rodAvg.range[1]}, confidence: ${rodAvg.confidence})
- Top methods: ${methods.slice(0, 5).map(m => m.name).join(', ') || 'none recorded'}
- Top flies: ${flies.slice(0, 5).map(f => f.name).join(', ') || 'none recorded'}
- Best spots: ${spots.slice(0, 5).map(s => s.name).join(', ') || 'none recorded'}
${characterContext}${dataQualityNote}

Write 3-4 paragraphs of practical advice. Reference the weather conditions and how they affect fly/method selection. Be specific about fly sizes, line choices, and retrieve styles. Keep it conversational but expert.`;

    // Quota (prompt 247): consumed immediately before the paid call.
    {
      const quotaClient = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      );
      if (!(await consumeAiQuota(quotaClient, user.id, "get-fishing-advice", 20))) {
        return new Response(JSON.stringify({ error: AI_QUOTA_EXCEEDED_MESSAGE }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      }
    }

    let adviceText = '';
    try {
      const aiResponse = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${Deno.env.get('LOVABLE_API_KEY')}`,
        },
        body: JSON.stringify({
          model: 'google/gemini-2.5-flash',
          messages: [{ role: 'user', content: aiPrompt }],
          max_tokens: 800,
        }),
      });

      if (aiResponse.ok) {
        const aiData = await aiResponse.json();
        adviceText = aiData.choices?.[0]?.message?.content ?? '';
      }
    } catch (aiErr) {
      console.error('AI advice generation failed:', aiErr);
    }

    if (!adviceText) {
      adviceText = `Based on ${totalReports} reports for ${venue} in ${season}, the predicted rod average is ${rodAvg.predicted} fish. Top methods: ${methods.slice(0, 3).map(m => m.name).join(', ')}. Top flies: ${flies.slice(0, 3).map(f => f.name).join(', ')}.`;
    }

    // 6. Save query record
    const { data: queryData, error: qError } = await supabase
      .from('queries')
      .insert({
        user_id: userId,
        venue,
        query_date: date,
        advice_text: adviceText,
        weather_data: weatherData ?? null,
      })
      .select('id')
      .single();

    if (qError) {
      console.error('Failed to save query:', qError);
    }

    const response = {
      advice: adviceText,
      prediction: {
        rod_average: rodAvg,
        methods: methods.map(m => ({ method: m.name, frequency: m.frequency, score: m.score })),
        flies: flies.map(f => ({ fly: f.name, frequency: f.frequency, score: f.score })),
        spots: spots.map(s => ({ spot: s.name, frequency: s.frequency, score: s.score })),
      },
      tier: 'premium' as const,
      season,
      reportCount: totalReports,
      personalReportCount: personalCount,
      queryId: queryData?.id,
      weatherData,
      model_info: {
        params_source: rodAvgParams.source,
        data_quality: venueProfile?.data_quality_flag ?? 'unknown',
        report_count: venueProfile?.report_count ?? 0,
        rod_mae: venueProfile?.rod_mae ?? null,
        confidence_interval: venueProfile
          ? [venueProfile.rod_mae_ci_lo, venueProfile.rod_mae_ci_hi]
          : null,
        character_notes: venueProfile?.character_notes ?? null,
      },
    };

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error('get-fishing-advice error:', err);
    return new Response(
      JSON.stringify({ error: 'Internal error' }), // 306 S9
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
