// Prompt 310 — the forecast for any venue or position, from MET Norway (through the shared cache).
// Body: {venue_id} or {lat, lon}, plus an optional date; the old {venue, date} by name still works
// for the four names below. Answer: {credit, days, beyond_from}; with a date, also the old
// top-level fields for that day, or the 306 "beyond the forecast" body. No weather is invented.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireUser } from '../_shared/user_auth.ts';
import { requireEnv } from '../_shared/env.ts';
import { getMet } from '../_shared/metno_fetch.ts';
import { londonDate } from '../_shared/metno.ts';
import { pickUsableVenue } from '../_shared/venue_visibility.ts';
import { resolveTestInputs, TestInputError } from '../_shared/test_inputs.ts';
import { testForecastAnswer, testInputsMarker } from '../_shared/test_forecast.ts';
import { forecastRange } from './range.ts';
import { forecastAnswer } from './answer.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// The four names the pre-310 body knew.
const VENUE_COORDINATES: Record<string, [number, number]> = {
  'Grafham Water': [52.2965, -0.3134],
  'Rutland Water': [52.6661, -0.6371],
  'Pitsford Water': [52.3167, -0.9167],
  'Ravensthorpe Reservoir': [52.3456, -0.8789],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  // Prompt 247 — signed-in users only.
  const auth = await requireUser(req, corsHeaders);
  if (auth.error) return auth.error;

  try {
    // deno-lint-ignore no-explicit-any
    let parsed: any;
    try { parsed = await req.json(); } catch { parsed = null; }
    const { venue, venue_id, lat: bodyLat, lon: bodyLon } = parsed ?? {};

    const admin = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'));
    // 331: a test login's chosen date and weather; null for everyone else.
    const testInputs = await resolveTestInputs(admin, auth.user.id, parsed && typeof parsed === 'object' ? parsed : {});
    const testWeather = testInputs?.test_weather;
    const date = testInputs?.test_date ?? parsed?.date;

    // Test weather needs no forecast range, so its test date may be any day.
    if (date != null && !(testWeather && testInputs?.test_date)) {
      const range = forecastRange(date, new Date());
      if (range.kind === 'invalid') return json({ error: 'Invalid date format. Use YYYY-MM-DD' }, 400);
      if (range.kind === 'past') return json({ error: 'Date cannot be in the past' }, 400);
    }

    let lat: number, lon: number;
    if (typeof venue_id === 'string' && venue_id.length > 0 && venue_id.length <= 80) {
      const { data, error } = await admin.from('venues_new')
        .select('venue_id, lifecycle, latitude, longitude').eq('venue_id', venue_id).limit(1);
      if (error) { console.error('get-weather-forecast venue read failed:', error.message); return json({ error: 'Internal error' }, 500); }
      // 296: a provisional venue is for its requesters only; rejected and merged venues for nobody.
      const row = await pickUsableVenue(admin, data, auth.user.id);
      if (!row) return json({ error: 'Venue not found' }, 404);
      if (row.latitude == null || row.longitude == null) return json({ error: 'Venue has no position' }, 404);
      lat = Number(row.latitude); lon = Number(row.longitude);
    } else if (typeof bodyLat === 'number' && typeof bodyLon === 'number'
      && Math.abs(bodyLat) <= 90 && Math.abs(bodyLon) <= 180) {
      lat = bodyLat; lon = bodyLon;
    } else if (typeof venue === 'string' && VENUE_COORDINATES[venue]) {
      [lat, lon] = VENUE_COORDINATES[venue];
    } else if (venue != null) {
      return json({ error: 'Invalid venue' }, 400);
    } else {
      return json({ error: 'Missing required parameters: venue_id, or lat and lon' }, 400);
    }

    const today = londonDate(new Date().toISOString());
    const asked = typeof date === 'string' ? date : null;
    if (testInputs && testWeather) return json(testForecastAnswer(testWeather, asked, today, testInputs));

    const met = await getMet(admin, lat, lon);
    console.log(`get-weather-forecast MET source=${met?.source ?? 'none'}`);
    if (!met) return json({ error: 'Forecast unavailable', reason: 'weather service error' }, 503);

    const answer = forecastAnswer(met.raw, today, asked, met.source !== 'live');
    return json(testInputs?.test_date
      ? { ...answer, test_inputs: testInputsMarker(testInputs, testInputs.test_date, false) }
      : answer);
  } catch (error) {
    if (error instanceof TestInputError) return json({ error: error.message }, 400);
    console.error('Unexpected error in get-weather-forecast:', error);
    return json({ error: 'Internal server error' }, 500);
  }
});
