import { supabase } from "@/integrations/supabase/client";
import type { WeatherData } from "./adviceService";

function createUnavailableWeather(): WeatherData {
  return {
    temperature: 0,
    windSpeed: 0,
    windDirection: '',
    conditions: 'Unavailable',
    precipitation: 0,
    precipitationProbability: 0,
    humidity: 0,
    pressure: 0,
    isFallback: true,
  };
}

/** "Forecast available from 12 Dec" (or without a date when none was sent). */
export function forecastAvailableText(availableFrom: unknown): string {
  if (typeof availableFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(availableFrom)) return 'Forecast not available yet';
  const d = new Date(`${availableFrom}T12:00:00Z`);
  return `Forecast available from ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

export async function getWeatherForecast(
  venue: string,
  date: string
): Promise<WeatherData> {
  try {
    const { data, error } = await supabase.functions.invoke('get-weather-forecast', {
      body: { venue, date }
    });
    
    if (error) {
      console.error('Weather API error:', error);
      throw new Error(error.message);
    }
    
    if (!data) {
      throw new Error('No weather data returned from API');
    }

    // 306: beyond the 5-day forecast the service sends no numbers, only when one will exist.
    if (data.available === false) {
      return {
        ...createUnavailableWeather(),
        conditions: forecastAvailableText(data.available_from),
        availableFrom: typeof data.available_from === 'string' ? data.available_from : undefined,
      };
    }
    
    return data as WeatherData;
    
  } catch (error) {
    console.error('Error fetching weather forecast:', error);
    return createUnavailableWeather();
  }
}

// ── 310: the days MET Norway gives for a venue ─────────────────────────────
export interface ForecastDay {
  date: string;
  temp_max_c: number | null;
  temp_min_c: number | null;
  temp_avg_c: number | null;
  precip_mm: number;
  wind_mean_ms: number | null;
  wind_max_ms: number | null;
  wind_direction_deg: number | null;
  cloud_pct: number | null;
}
export interface ForecastDays { credit: string; days: ForecastDay[]; beyond_from: string | null }

/** The first three days show one temperature; from the fourth day on, the day's range ("6–9°C"). */
export function forecastTempText(d: Pick<ForecastDay, "temp_max_c" | "temp_min_c" | "temp_avg_c">, index: number): string {
  if (d.temp_max_c == null || d.temp_min_c == null) return "";
  if (index >= 3) return `${Math.round(d.temp_min_c)}–${Math.round(d.temp_max_c)}°C`;
  return `${Math.round(d.temp_avg_c ?? (d.temp_max_c + d.temp_min_c) / 2)}°C`;
}

/** null when the forecast could not be read; never made-up days. */
export async function getForecastDays(venueId: string): Promise<ForecastDays | null> {
  try {
    const { data, error } = await supabase.functions.invoke('get-weather-forecast', { body: { venue_id: venueId } });
    if (error || !data || !Array.isArray(data.days) || typeof data.credit !== 'string') {
      if (error) console.error('Forecast error:', error);
      return null;
    }
    return data as ForecastDays;
  } catch (error) {
    console.error('Error fetching forecast days:', error);
    return null;
  }
}
