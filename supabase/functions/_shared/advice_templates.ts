// 262: advice text and tactical plan, shared by get-venue-advice. Moved from the RN app
// (FishingDiary/src/lib/adviceTemplates.ts) so both apps read one implementation.

export interface DailyForecast {
  temp_max_c?: number | null
  temp_avg_c?: number | null
  wind_max_mph?: number | null
  wind_direction?: number | null
  cloud_pct?: number | null
  precip_mm?: number | null
}
export interface TacticalPlanRow { label: string; rig: string; flies: string; where: string; why: string }
export interface PlanTableRow { slot: number; label: string; rig: string; flies: string; where_text: string; why: string }
export type FlyEntry = { n: string; s: number; o: number; r: string; su: string; hm: number[]; cm: number }

const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW']
export function windCardinal(deg: number | null | undefined): string {
  if (deg == null) return '?'
  return COMPASS[Math.round(deg / 22.5) % 16]
}

export function seasonBucket(month: number): string {
  if ([12, 1, 2].includes(month)) return 'winter'
  if ([3, 4].includes(month)) return 'early_spring'
  if (month === 5) return 'late_spring'
  if ([6, 7, 8].includes(month)) return 'summer'
  return 'autumn'
}

export const WATER_KIND_MAP: Record<string, string> = {
  large_reservoir: 'stillwater_large', medium_fishery: 'stillwater_small',
  small_commercial: 'stillwater_small', hill_loch: 'stillwater_wild', lough: 'stillwater_wild',
  spate: 'river_spate', freestone: 'river_spate', salmon_river: 'river_spate',
  chalk_stream: 'river_chalk', limestone: 'river_chalk', spring_fed: 'river_chalk',
  mixed: 'stillwater_small',
  // 309: the plan file's three new kinds
  stocked_loch: 'stillwater_stocked_loch', upland_reservoir: 'stillwater_upland', small_stream: 'river_small_stream',
}
const ARCHETYPE_FOR_WT_ID: Record<number, string> = {
  1: 'medium_fishery', 2: 'large_reservoir', 3: 'freestone', 4: 'chalk_stream',
  5: 'spate', 6: 'limestone', 7: 'hill_loch',
}
const RIVER_ARCHETYPES = new Set(['spate', 'freestone', 'salmon_river', 'chalk_stream', 'limestone', 'spring_fed', 'small_stream'])
const RIVER_WT_IDS = new Set([3, 4, 5, 6])

/** The slice's archetype, unless it is empty or contradicts the venue's water type. */
export function resolveArchetype(bundled: string | undefined | null, wt: number | undefined | null): string {
  const fallback = (wt != null ? ARCHETYPE_FOR_WT_ID[wt] : undefined) ?? 'medium_fishery'
  const a = (bundled ?? '').trim().toLowerCase()
  if (!a || !(a in WATER_KIND_MAP)) return fallback
  if (wt != null && ARCHETYPE_FOR_WT_ID[wt] && RIVER_ARCHETYPES.has(a) !== RIVER_WT_IDS.has(wt)) return fallback
  return a
}
export function waterKindFor(archetype: string): string {
  return WATER_KIND_MAP[archetype.toLowerCase()] ?? 'stillwater_small'
}

/** Read of the day. Every sentence rests on a figure in `daily`; a missing figure says nothing. */
// 309: `opts.eight` uses the plan file's eight season buckets (pass the latitude-shifted month),
// and the grayling sentence is said only when `opts.grayling` is true. Without `opts`: as before.
export function buildReadText(daily: DailyForecast, month: number, opts?: { eight?: boolean; grayling?: boolean; water?: 'river' | 'stillwater'; boats?: number | null }): string {
  const tmax = daily.temp_max_c, tmean = daily.temp_avg_c, wind = daily.wind_max_mph
  const windDir = daily.wind_direction, cloud = daily.cloud_pct, precip = daily.precip_mm ?? 0
  const f1 = (x: number | null | undefined) => x == null ? '?' : x.toFixed(1)
  const parts: string[] = []
  if (opts?.eight) {
    if ([11, 12, 1, 2].includes(month)) {
      if (opts.water === 'river') parts.push(opts.grayling
        ? 'Cold-water conditions. Grayling feed best around the middle of the day; fish slow and deep in the steadier pools.'
        : 'Cold-water conditions. Fish slow and deep in the steadier pools.')
      else if (opts.water === 'stillwater') parts.push('Cold-water conditions. Slow retrieves, fished deep.')
      else parts.push(opts.grayling
        ? 'Cold-water conditions. Grayling focus on rivers, slow-retrieve tactics on stillwaters.'
        : 'Cold-water conditions. Slow-retrieve tactics on stillwaters.')
    } else if (month === 3 || month === 4) {
      const name = month === 3 ? 'early spring' : 'spring'
      parts.push(tmean != null && tmean > 11
        ? `Mild for ${name}${tmax != null ? ` at ${tmax.toFixed(1)}°C` : ''} — fish metabolism is waking up after the cold.`
        : `${name[0].toUpperCase()}${name.slice(1)}, mean ${f1(tmean)}°C — fish still lethargic. Focus on the warmer afternoon window.`)
    } else if (month === 5) {
      parts.push(`Peak dry-fly conditions, ${f1(tmax)}°C afternoon high.`)
    } else if (month === 6) {
      parts.push(`Early summer, ${f1(tmax)}°C afternoon high.`)
    } else if ([7, 8].includes(month)) {
      parts.push(`High-summer temperatures (${f1(tmax)}°C). Scale down, fish early and late.`)
    } else if (month === 9) {
      parts.push(`Early autumn, ${f1(tmean)}°C mean.`)
    } else {
      parts.push(`Autumn conditions, ${f1(tmean)}°C mean. Pre-spawning aggression.`)
    }
  } else if ([12, 1, 2].includes(month)) {
    parts.push('Cold-water conditions. Grayling focus on rivers, slow-retrieve tactics on stillwaters.')
  } else if ([3, 4].includes(month)) {
    parts.push(tmean != null && tmean > 11
      ? `Mild for early spring${tmax != null ? ` at ${tmax.toFixed(1)}°C` : ''} — fish metabolism is waking up after the early-spring cold.`
      : `Early spring, mean ${f1(tmean)}°C — fish still lethargic. Focus on the warmer afternoon window.`)
  } else if ([5, 6].includes(month)) {
    parts.push(`Peak dry-fly conditions, ${f1(tmax)}°C afternoon high.`)
  } else if ([7, 8].includes(month)) {
    parts.push(`High-summer temperatures (${f1(tmax)}°C). Scale down, fish early and late.`)
  } else {
    parts.push(`Autumn conditions, ${f1(tmean)}°C mean. Pre-spawning aggression.`)
  }
  if (cloud != null && cloud > 75) parts.push('Heavy cloud cover will keep fish active throughout the day — classic buzzer / subsurface conditions.')
  else if (cloud != null && cloud > 40) parts.push('Mixed cloud — adaptable conditions, watch the sky.')
  else if (cloud != null) parts.push('Bright conditions — fish deeper, use smaller flies, stalk shaded areas.')
  if (wind != null) {
    const from = windDir != null ? ` from the ${windCardinal(windDir)}` : ''
    const mph = Math.round(wind)
    if (opts?.eight && opts.water === 'river' && wind > 10) parts.push(wind > 15
      ? `Strong wind up to ${mph} mph${from} — fish the sheltered bank and the lower runs; heavier flies turn over better.`
      : `Moderate wind up to ${mph} mph${from} — a ripple on the pools helps hide you; keep casts short and accurate.`)
    else if (wind > 15) parts.push(opts?.eight && opts.water === 'stillwater' && opts.boats !== 1
      ? `Strong wind up to ${mph} mph${from} — fish the downwind shore where food concentrates.`
      : `Strong wind up to ${Math.round(wind)} mph${from} — drifts will be fast, boat control difficult; bank anglers should fish the downwind shore where food concentrates.`)
    else if (wind > 10) parts.push(`Moderate wind up to ${Math.round(wind)} mph${from} — good for wind-lane tactics; fish the downwind end of drifts.`)
    else parts.push(`Light wind (${Math.round(wind)} mph${from}) — delicate presentation matters, fish can see you easily.`)
  }
  if (precip > 5) parts.push(opts?.eight && opts.water === 'stillwater'
    ? `Significant rain expected (${precip.toFixed(1)} mm).`
    : `Significant rain expected (${precip.toFixed(1)} mm) — water will rise and colour; weighted patterns become key.`)
  else if (precip > 0.5) parts.push(`Light rain (${precip.toFixed(1)} mm) — little effect.`)
  return parts.join(' ')
}

/** 309: fills {cardinal} / {wind_max} / {cloud} in one text, as buildTacticalPlan does. */
export function planTextFiller(daily: DailyForecast): (s: string) => string {
  const cardinal = windCardinal(daily.wind_direction)
  const subs: Record<string, string> = {
    cardinal: cardinal === '?' ? 'prevailing' : cardinal,
    wind_max: daily.wind_max_mph != null ? Math.round(daily.wind_max_mph).toString() : '?',
    cloud: daily.cloud_pct != null ? Math.round(daily.cloud_pct).toString() : '?',
  }
  return (s: string) => s.replace(/\{(cardinal|wind_max|cloud)\}/g, (_, k: string) => subs[k])
}

/** Tactical plan: the template rows with {cardinal} / {wind_max} / {cloud} filled from the forecast. */
export function buildTacticalPlan(daily: DailyForecast, rows: PlanTableRow[]): TacticalPlanRow[] {
  const cardinal = windCardinal(daily.wind_direction)
  const subs: Record<string, string> = {
    cardinal: cardinal === '?' ? 'prevailing' : cardinal,
    wind_max: daily.wind_max_mph != null ? Math.round(daily.wind_max_mph).toString() : '?',
    cloud: daily.cloud_pct != null ? Math.round(daily.cloud_pct).toString() : '?',
  }
  const sub = (s: string) => s.replace(/\{(cardinal|wind_max|cloud)\}/g, (_, k: string) => subs[k])
  return [...rows].sort((a, b) => a.slot - b.slot)
    .filter((r) => r.label !== 'n/a')
    .map((r) => ({ label: sub(r.label), rig: sub(r.rig), flies: sub(r.flies), where: sub(r.where_text), why: sub(r.why) }))
}

/** The venue's flies for the month: hatch-month flies and strong all-season flies first, topped up. */
export function filterFliesForMonth(flies: FlyEntry[], month: number, maxOut = 12): FlyEntry[] {
  const offType = (f: FlyEntry) => f.r === 'OFF-TYPE' || f.su === 'occasional'
  const out: FlyEntry[] = []
  for (const f of flies) {
    if (offType(f)) continue
    if ((f.hm || []).includes(month)) { out.push(f); continue }
    if (['CANONICAL', 'STRONG', 'MEDIUM'].includes(f.r) && (f.cm || 0) >= 3) out.push(f)
  }
  const seen = new Set(out.map((f) => f.n))
  for (const f of flies) {
    if (out.length >= maxOut) break
    if (!seen.has(f.n) && !offType(f)) out.push(f)
  }
  return out.slice(0, maxOut)
}
