// 314: the pressure the advice shows and bands. Sea level, never the venue-height figure: the
// bands below are sea-level thresholds, and forecasts and barometers quote sea level.
// No Deno or network use, so the tests import this file as deployed.
export function classifyPressure(hPa: number): 'low' | 'medium' | 'high' {
  if (hPa < 1005) return 'low'
  if (hPa <= 1020) return 'medium'
  return 'high'
}

/** A MET Norway day's pressure for the advice, or null when the day has none. */
export function advicePressure(day: { pressure_msl_hpa: number | null }): { pressure_hpa: number, band: 'low' | 'medium' | 'high' } | null {
  if (day.pressure_msl_hpa == null) return null
  const pressure_hpa = Math.round(day.pressure_msl_hpa)
  return { pressure_hpa, band: classifyPressure(pressure_hpa) }
}
