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
