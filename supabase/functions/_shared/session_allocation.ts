// Pure session-summary maths for compute-session-summary and batch-recompute (no Deno or network
// use, so the project's tests can import it). It sits in _shared because a function cannot bundle a
// file from another function's folder (274).
//
// 270: every time is minutes since the session's start, so a session over midnight stays in
// order; periods cover the whole session; the last period's end is inclusive; an event outside
// every period goes to the nearest one; a catch is credited to the fly on the catch row; a change
// only replaces the setup fields it carries.

export interface WeatherSnapshot {
  time: string
  temp: number
  wind_speed: number
  wind_dir: string
  precip: number
  pressure: number
  humidity: number
  /** 298: the exact instant (UTC ISO). Snapshots written before 298 have none. */
  observed_at?: string | null
  /** 298: minutes the clock at the weather's position is ahead of UTC; `time` is that clock. */
  utc_offset_min?: number | null
}

export interface Setup {
  style: string | null
  rig: string | null
  line_type: string | null
  retrieve: string | null
  spot: string | null
  fly_pattern: string | null
  fly_size: number | null
}

export interface PeriodBoundary {
  /** Minutes since the session's start (fractional). */
  startMins: number
  endMins: number
  snapshots: WeatherSnapshot[]
  weatherConfidence: string
}

export interface SessionTimes {
  start_time?: string | null
  end_time?: string | null
  created_at?: string | null
  duration_minutes?: number | null
}

export interface SessionClock {
  /** Epoch ms of the session's start. */
  startMs: number
  /** Local minute of the day at the session's start (fractional), for the HH:MM strings. */
  localStartMins: number
}

const EMPTY_SETUP: Setup = { style: null, rig: null, line_type: null, retrieve: null, spot: null, fly_pattern: null, fly_size: null }

function parseHHMM(time: string): number {
  const parts = String(time ?? '').split(':')
  return (parseInt(parts[0]) || 0) * 60 + (parseInt(parts[1] || '0') || 0)
}

function mod1440(mins: number): number {
  return ((mins % 1440) + 1440) % 1440
}

export function minutesToHHMM(mins: number): string {
  const whole = Math.floor(mod1440(mins))
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

function utcMinuteOfDay(ms: number): number {
  const d = new Date(ms)
  return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60
}

/** Minutes UK local time is ahead of UTC at this instant (0 or 60). */
export function ukOffsetMinutes(ms: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms))
    const h = parseInt(parts.find(p => p.type === 'hour')?.value ?? '0') % 24
    const m = parseInt(parts.find(p => p.type === 'minute')?.value ?? '0')
    const d = new Date(ms)
    let diff = h * 60 + m - (d.getUTCHours() * 60 + d.getUTCMinutes())
    if (diff > 720) diff -= 1440
    if (diff < -720) diff += 1440
    return diff
  } catch {
    return 0
  }
}

/** 298: the snapshot's instant in epoch ms, or null for a snapshot written before 298. */
export function observedMs(s: WeatherSnapshot | null | undefined): number | null {
  const ms = s && typeof s.observed_at === 'string' ? Date.parse(s.observed_at) : NaN
  return Number.isNaN(ms) ? null : ms
}

/**
 * Minutes the weather log's "HH:MM" strings are ahead of UTC. The log is written in UK local time;
 * some older logs are in UTC, so in summer the first snapshot decides which.
 */
export function weatherLogOffset(startMs: number, weatherLog: WeatherSnapshot[]): number {
  const log = weatherLog || []
  // 298: only snapshots with no instant are read by their "HH:MM"; a log made only of new
  // snapshots uses the offset of the place they were taken for.
  const legacy = log.filter(s => observedMs(s) === null)
  if (log.length > 0 && legacy.length === 0) {
    const placed = log.find(s => typeof s.utc_offset_min === 'number' && Number.isFinite(s.utc_offset_min))
    if (placed) return placed.utc_offset_min as number
  }
  const uk = ukOffsetMinutes(startMs)
  if (uk === 0 || legacy.length === 0) return uk
  let diff = parseHHMM(legacy[0].time) - utcMinuteOfDay(startMs)
  if (diff > 720) diff -= 1440
  if (diff < -720) diff += 1440
  return diff >= uk / 2 ? uk : 0
}

export function sessionClock(session: SessionTimes, events: any[], weatherLog: WeatherSnapshot[]): SessionClock {
  const candidates = [session.start_time, session.created_at, (events || []).find(hasEventTime)?.event_time]
  let startMs = NaN
  for (const c of candidates) {
    if (c && !Number.isNaN(Date.parse(c))) { startMs = Date.parse(c); break }
  }
  if (Number.isNaN(startMs)) startMs = 0
  const offset = weatherLogOffset(startMs, weatherLog || [])
  return { startMs, localStartMins: mod1440(utcMinuteOfDay(startMs) + offset) }
}

/**
 * An event may have no recorded time (e.g. placed by hand); it is counted but never given a clock
 * time: not the session's start, not now.
 */
export function hasEventTime(e: any): boolean {
  return !!e && e.event_time != null && !Number.isNaN(Date.parse(e.event_time))
}

function relMinutes(iso: string, clock: SessionClock): number {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? 0 : (ms - clock.startMs) / 60000
}

/** Snapshot times as minutes since the session's start, kept in order across midnight. Each entry by its own rule. */
export function snapshotRelMinutes(weatherLog: WeatherSnapshot[], clock: SessionClock): number[] {
  const out: number[] = []
  let prevAbs = -Infinity
  let firstLegacy = true
  for (let i = 0; i < weatherLog.length; i++) {
    // 298: a snapshot with its instant is placed by it; one without keeps the "HH:MM" rule.
    const at = observedMs(weatherLog[i])
    if (at !== null) { out.push((at - clock.startMs) / 60000); continue }
    let abs = parseHHMM(weatherLog[i].time)
    if (firstLegacy) {
      firstLegacy = false
      if (abs - clock.localStartMins < -720) abs += 1440
      if (abs - clock.localStartMins > 720) abs -= 1440
    } else {
      while (abs < prevAbs) abs += 1440
    }
    prevAbs = abs
    out.push(abs - clock.localStartMins)
  }
  return out
}

function getQuadrant(dir: string | null): string {
  if (!dir) return 'N'
  const map: Record<string, string> = {
    'N': 'N', 'NNE': 'N', 'NE': 'N',
    'ENE': 'E', 'E': 'E', 'ESE': 'E', 'SE': 'E',
    'SSE': 'S', 'S': 'S', 'SSW': 'S', 'SW': 'S',
    'WSW': 'W', 'W': 'W', 'WNW': 'W', 'NW': 'W',
    'NNW': 'N'
  }
  return map[dir.toUpperCase()] || 'N'
}

function getPrecipCategory(precip: number): string {
  if (!precip || precip === 0) return 'dry'
  if (precip < 2) return 'light'
  if (precip <= 8) return 'moderate'
  return 'heavy'
}

function extractSetup(event: any): Setup {
  return {
    style: event.style || null,
    rig: event.rig || null,
    line_type: event.line_type || null,
    retrieve: event.retrieve || null,
    spot: event.spot || null,
    fly_pattern: event.fly_pattern || null,
    fly_size: event.fly_size ?? null,
  }
}

function extractSetupFromChangeFrom(changeFrom: any): Setup {
  if (!changeFrom || typeof changeFrom !== 'object') return { ...EMPTY_SETUP }
  return {
    style: changeFrom.style || null,
    rig: changeFrom.rig || null,
    line_type: changeFrom.line_type || null,
    retrieve: changeFrom.retrieve || null,
    spot: changeFrom.spot || null,
    fly_pattern: changeFrom.fly_pattern || null,
    fly_size: changeFrom.fly_size ?? null,
  }
}

/** Only the fields a row actually carries. */
function nonNull(s: Setup): Partial<Setup> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(s)) {
    if (v !== null && v !== undefined && v !== '') out[k] = v
  }
  return out as Partial<Setup>
}

function techniqueKey(s: Setup): string {
  return `${s.style || 'Unknown'}|${s.rig || ''}|${s.line_type || ''}|${s.retrieve || ''}`
}

function flyKeyOf(pattern: string | null, size: number | null | undefined): string {
  return `${pattern || 'Unknown'}|${size ?? ''}`
}

function averageWeather(snapshots: WeatherSnapshot[]): any {
  if (snapshots.length === 0) {
    return { temp: null, wind_speed: null, wind_dir: null, precip: null, pressure: null, humidity: null }
  }
  const avg = (arr: (number | undefined | null)[]) => {
    const valid = arr.filter((v): v is number => v !== null && v !== undefined)
    return valid.length > 0 ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length * 10) / 10 : null
  }
  return {
    temp: avg(snapshots.map(s => s.temp)),
    wind_speed: avg(snapshots.map(s => s.wind_speed)),
    wind_dir: snapshots[0].wind_dir,
    precip: avg(snapshots.map(s => s.precip)),
    pressure: avg(snapshots.map(s => s.pressure)),
    humidity: avg(snapshots.map(s => s.humidity)),
  }
}

export function fallbackWeatherFromEvents(events: any[]): any {
  const withWeather = events.filter((e: any) => e.event_temp !== null && e.event_temp !== undefined)
  if (withWeather.length === 0) {
    return { temp: null, wind_speed: null, wind_dir: null, precip: null, pressure: null, humidity: null }
  }
  const avg = (arr: (number | null)[]) => {
    const valid = arr.filter((v): v is number => v !== null && v !== undefined)
    return valid.length > 0 ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length * 10) / 10 : null
  }
  return {
    temp: avg(withWeather.map((e: any) => e.event_temp)),
    wind_speed: avg(withWeather.map((e: any) => e.event_wind_speed)),
    wind_dir: withWeather[0]?.event_wind_dir || null,
    precip: null,
    pressure: avg(withWeather.map((e: any) => e.event_pressure)),
    humidity: null,
  }
}

// ===== WEATHER PERIOD SEGMENTATION =====
// Drift is measured from period START, not between consecutive snapshots.
// Thresholds: temp +/-3C, wind +/-5mph, wind quadrant change, precip category change.
// 270: the first period starts at min(0, first snapshot); the last ends at
// max(session end, last event).

export function segmentWeatherPeriods(
  weatherLog: WeatherSnapshot[],
  session: SessionTimes,
  events: any[],
  clock: SessionClock,
): PeriodBoundary[] {
  const log = weatherLog || []
  const eventRel = (events || []).filter(hasEventTime).map((e: any) => relMinutes(e.event_time, clock))
  const lastEvent = eventRel.length > 0 ? Math.max(...eventRel) : 0

  let sessionEnd: number | null = null
  if (session.end_time && !Number.isNaN(Date.parse(session.end_time))) sessionEnd = relMinutes(session.end_time, clock)
  else if (session.duration_minutes) sessionEnd = session.duration_minutes

  if (log.length === 0) {
    const end = Math.max(sessionEnd ?? (session.duration_minutes || 480), lastEvent, 1)
    return [{ startMins: 0, endMins: end, snapshots: [], weatherConfidence: 'no_weather_log' }]
  }

  const snapRel = snapshotRelMinutes(log, clock)
  const periods: PeriodBoundary[] = []
  let periodStart = Math.min(0, snapRel[0])
  let periodStartWeather = log[0]
  let currentSnapshots: WeatherSnapshot[] = [log[0]]

  for (let i = 1; i < log.length; i++) {
    const snap = log[i]
    const breached =
      Math.abs(snap.temp - periodStartWeather.temp) > 3 ||
      Math.abs(snap.wind_speed - periodStartWeather.wind_speed) > 5 ||
      getQuadrant(snap.wind_dir) !== getQuadrant(periodStartWeather.wind_dir) ||
      getPrecipCategory(snap.precip) !== getPrecipCategory(periodStartWeather.precip)

    if (breached && snapRel[i] > periodStart) {
      periods.push({ startMins: periodStart, endMins: snapRel[i], snapshots: currentSnapshots, weatherConfidence: 'measured' })
      periodStart = snapRel[i]
      periodStartWeather = snap
      currentSnapshots = [snap]
    } else {
      currentSnapshots.push(snap)
    }
  }

  const end = Math.max(sessionEnd ?? (snapRel[snapRel.length - 1] + 15), lastEvent, periodStart + 1)
  periods.push({ startMins: periodStart, endMins: end, snapshots: currentSnapshots, weatherConfidence: 'measured' })
  return periods
}

/** The period an event belongs to: the last period's end is inclusive; outside all → nearest. */
function periodIndexFor(mins: number, periods: PeriodBoundary[]): number {
  for (let i = 0; i < periods.length; i++) {
    if (mins >= periods[i].startMins && mins < periods[i].endMins) return i
  }
  if (mins < periods[0].startMins) return 0
  return periods.length - 1 // inclusive end of the last period, and anything after it
}

// ===== EVENT ALLOCATION =====
// Track current setup; on each event allocate elapsed time to the setup in force,
// credit catches, merge changes into the setup. Setup carries across period boundaries.

export function allocateEventsToPeriods(
  periodBoundaries: PeriodBoundary[],
  events: any[],
  clock: SessionClock,
): { weatherPeriods: any[], totalFish: number, setupChanges: any[] } {

  // 274: timed events first, in time order; untimed ones after them, in sort_order. An untimed
  // event sits where the last timed one was (the session's start when there is none) only to pick
  // its weather period; it adds no fishing time and no hour of the day.
  const withTime = (events || [])
    .map((e: any, i: number) => ({ e, i, timed: hasEventTime(e), m: hasEventTime(e) ? relMinutes(e.event_time, clock) : 0 }))
  const timedOnes = withTime.filter(x => x.timed)
    .sort((a, b) => a.m - b.m || (a.e.sort_order ?? 0) - (b.e.sort_order ?? 0) || a.i - b.i)
  const anchor = timedOnes.length > 0 ? timedOnes[timedOnes.length - 1].m : 0
  const untimedOnes = withTime.filter(x => !x.timed)
    .map(x => ({ ...x, m: anchor }))
    .sort((a, b) => (a.e.sort_order ?? 0) - (b.e.sort_order ?? 0) || a.i - b.i)
  const ordered = [...timedOnes, ...untimedOnes]

  let carryOverSetup: Setup | null = null
  const allSetupChanges: any[] = []
  let totalFish = 0

  // Initial setup from the first event
  if (ordered.length > 0) {
    const first = ordered[0].e
    carryOverSetup = first.event_type === 'change' && first.change_from
      ? extractSetupFromChangeFrom(first.change_from)
      : extractSetup(first)
  }

  const byPeriod: (typeof ordered)[] = periodBoundaries.map(() => [])
  for (const item of ordered) byPeriod[periodIndexFor(item.m, periodBoundaries)].push(item)

  const weatherPeriods = periodBoundaries.map((period, pIdx) => {
    const techniques: Record<string, { technique: string, rig: string, line: string, retrieve: string, minutes: number, catches: number }> = {}
    const spots: Record<string, { spot: string, minutes: number, catches: number }> = {}
    const flies: Record<string, { fly: string, hook_size: number | null, minutes: number, catches: number }> = {}
    const catchByHour: Record<string, number> = {}
    let fishCount = 0

    let currentSetup: Setup | null = carryOverSetup

    const addTime = (setup: Setup | null, minutes: number) => {
      if (!setup || minutes <= 0) return
      const tKey = techniqueKey(setup)
      if (!techniques[tKey]) {
        techniques[tKey] = { technique: setup.style || 'Unknown', rig: setup.rig || '', line: setup.line_type || '', retrieve: setup.retrieve || '', minutes: 0, catches: 0 }
      }
      techniques[tKey].minutes += minutes

      const sKey = setup.spot || 'Unknown'
      if (!spots[sKey]) spots[sKey] = { spot: sKey, minutes: 0, catches: 0 }
      spots[sKey].minutes += minutes

      const fKey = flyKeyOf(setup.fly_pattern, setup.fly_size)
      if (!flies[fKey]) flies[fKey] = { fly: setup.fly_pattern || 'Unknown', hook_size: setup.fly_size, minutes: 0, catches: 0 }
      flies[fKey].minutes += minutes
    }

    let lastMins = period.startMins

    for (const { e: event, m, timed } of byPeriod[pIdx]) {
      // An event assigned from outside the period is timed at the period's nearest edge.
      // 274: an untimed event moves the clock nowhere.
      const eventMins = timed ? Math.min(Math.max(m, period.startMins), period.endMins) : lastMins
      addTime(currentSetup, Math.max(0, eventMins - lastMins))

      if (event.event_type === 'catch') {
        fishCount++
        totalFish++
        const setup = currentSetup ?? { ...EMPTY_SETUP }

        const tKey = techniqueKey(setup)
        if (techniques[tKey]) techniques[tKey].catches++
        else techniques[tKey] = { technique: setup.style || 'Unknown', rig: setup.rig || '', line: setup.line_type || '', retrieve: setup.retrieve || '', minutes: 0, catches: 1 }

        const sKey = setup.spot || 'Unknown'
        if (spots[sKey]) spots[sKey].catches++
        else spots[sKey] = { spot: sKey, minutes: 0, catches: 1 }

        // 270: credit the fly on the catch row; the rig's fly only when the catch has none.
        const caughtPattern: string | null = event.fly_pattern || null
        const pattern = caughtPattern ?? setup.fly_pattern
        const size: number | null = caughtPattern ? (event.fly_size ?? null) : setup.fly_size
        const fKey = flyKeyOf(pattern, size)
        if (flies[fKey]) flies[fKey].catches++
        else flies[fKey] = { fly: pattern || 'Unknown', hook_size: size, minutes: 0, catches: 1 }

        // 274: a catch with no recorded time is in no hour.
        if (timed) {
          const localHour = String(Math.floor(mod1440(clock.localStartMins + m) / 60))
          catchByHour[localHour] = (catchByHour[localHour] || 0) + 1
        }
      }

      if (event.event_type === 'change') {
        const oldStyle = currentSetup?.style || 'Unknown'
        // 270: only the fields the change carries replace the old ones.
        currentSetup = { ...(currentSetup ?? EMPTY_SETUP), ...nonNull(extractSetup(event)) }
        allSetupChanges.push({
          time: event.event_time ?? null,
          from_technique: oldStyle,
          to_technique: currentSetup.style || 'Unknown'
        })
      }

      lastMins = eventMins
    }

    addTime(currentSetup, Math.max(0, period.endMins - lastMins))
    carryOverSetup = currentSetup

    return {
      start: minutesToHHMM(clock.localStartMins + period.startMins),
      end: minutesToHHMM(clock.localStartMins + period.endMins),
      weather: averageWeather(period.snapshots),
      weather_confidence: period.weatherConfidence,
      duration_mins: Math.round(period.endMins - period.startMins),
      fish_count: fishCount,
      techniques: Object.values(techniques).map(t => ({ ...t, minutes: Math.round(t.minutes) })),
      spots: Object.values(spots).map(s => ({ ...s, minutes: Math.round(s.minutes) })),
      flies: Object.values(flies).map(f => ({ ...f, minutes: Math.round(f.minutes) })),
      catch_by_hour: catchByHour,
    }
  })

  return { weatherPeriods, totalFish, setupChanges: allSetupChanges }
}

/** Segmentation and allocation for one session, as compute-session-summary uses them. */
export function summariseSession(session: SessionTimes & { weather_log?: WeatherSnapshot[] | null }, events: any[]) {
  const weatherLog: WeatherSnapshot[] = session.weather_log || []
  const clock = sessionClock(session, events || [], weatherLog)
  const periods = segmentWeatherPeriods(weatherLog, session, events || [], clock)
  return { ...allocateEventsToPeriods(periods, events || [], clock), weatherLog }
}
