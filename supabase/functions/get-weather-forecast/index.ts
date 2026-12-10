import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireUser } from '../_shared/user_auth.ts';
import { requireEnv } from '../_shared/env.ts';
import { getOpenWeather, owmDeps } from '../_shared/openweather.ts';
import { forecastRange } from './range.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Venue coordinates mapping
const VENUE_COORDINATES: Record<string, [number, number]> = {
  'Grafham Water': [52.2965, -0.3134],
  'Rutland Water': [52.6661, -0.6371],
  'Pitsford Water': [52.3167, -0.9167],
  'Ravensthorpe Reservoir': [52.3456, -0.8789],
};

// Convert degrees to cardinal direction
function getCardinalDirection(degrees: number): string {
  const directions = [
    'N', 'NNE', 'NE', 'ENE', 
    'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 
    'W', 'WNW', 'NW', 'NNW'
  ];
  
  // Normalize degrees to 0-360
  const normalized = ((degrees % 360) + 360) % 360;
  
  // Calculate index (16 directions, so 360/16 = 22.5 degrees per direction)
  const index = Math.round(normalized / 22.5) % 16;
  
  return directions[index];
}

// Find forecast closest to target date at noon
function findClosestForecast(forecasts: any[], targetDate: string) {
  const targetTime = new Date(`${targetDate}T12:00:00Z`).getTime();
  
  let closest = forecasts[0];
  let minDiff = Math.abs(new Date(forecasts[0].dt * 1000).getTime() - targetTime);
  
  for (const forecast of forecasts) {
    const forecastTime = new Date(forecast.dt * 1000).getTime();
    const diff = Math.abs(forecastTime - targetTime);
    
    if (diff < minDiff) {
      minDiff = diff;
      closest = forecast;
    }
  }
  
  return closest;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Prompt 247 — signed-in users only.
  const auth = await requireUser(req, corsHeaders);
  if (auth.error) return auth.error;

  try {
    let parsed: any;
    try { parsed = await req.json(); } catch { parsed = null; }
    const { venue, date } = parsed ?? {};
    
    // Validate inputs
    if (!venue || !date) {
      return new Response(
        JSON.stringify({ error: 'Missing required parameters: venue and date' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // Get coordinates for venue
    const coordinates = VENUE_COORDINATES[venue];
    if (!coordinates) {
      return new Response(
        JSON.stringify({ error: 'Invalid venue' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    const [lat, lon] = coordinates;
    
    // Get API key
    const apiKey = Deno.env.get('OPENWEATHER_API_KEY');
    if (!apiKey) {
      console.error('OPENWEATHER_API_KEY not configured');
      return new Response(
        JSON.stringify({ error: 'Weather service not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // 306: no invented weather. Beyond the 5-day forecast the answer says so and carries no weather fields.
    const range = forecastRange(date, new Date());
    if (range.kind === 'invalid') {
      return new Response(
        JSON.stringify({ error: 'Invalid date format. Use YYYY-MM-DD' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (range.kind === 'past') {
      return new Response(
        JSON.stringify({ error: 'Date cannot be in the past' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (range.kind === 'beyond') {
      return new Response(
        JSON.stringify(range.body),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 304: OpenWeather through the shared 30-minute cache; only an uncached call counts
    // against this user's daily cap. Over the cap, an earlier answer or "forecast unavailable".
    const admin = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'));
    const ow = await getOpenWeather(owmDeps(admin, apiKey), auth.user.id, 'forecast', lat, lon);
    console.log(`get-weather-forecast OpenWeather source=${ow.source} venue=${venue} date=${date}`);

    if (!ow.data) {
      if (ow.source === 'error' && ow.status === 401) {
        return new Response(
          JSON.stringify({ error: 'Invalid weather API key' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ error: 'Forecast unavailable', reason: ow.source === 'capped' ? 'daily limit reached' : 'weather service error' }),
        { status: ow.source === 'capped' ? 429 : 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const weatherData = ow.data;

    if (!weatherData.list || weatherData.list.length === 0) {
      console.error('No forecast data available');
      return new Response(
        JSON.stringify({ error: 'No forecast data available' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // Find closest forecast to requested date at noon
    const closestForecast = findClosestForecast(weatherData.list, date);
    
    // Extract and transform weather data
    const result = {
      temperature: Math.round(closestForecast.main.temp),
      windSpeed: Math.round(closestForecast.wind.speed * 2.237), // m/s to mph
      windDirection: getCardinalDirection(closestForecast.wind.deg),
      conditions: closestForecast.weather[0].description,
      precipitation: closestForecast.rain?.['3h'] || 0,
      precipitationProbability: Math.round((closestForecast.pop || 0) * 100),
      humidity: closestForecast.main.humidity,
      pressure: closestForecast.main.pressure,
      cached: ow.source !== 'live', // 304: true when served from the cache
    };
    
    console.log('Weather forecast result:', result);
    
    return new Response(
      JSON.stringify(result),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
    
  } catch (error) {
    console.error('Unexpected error in get-weather-forecast:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
