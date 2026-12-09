// 284: what shared diaries show at a venue (`diary_detail`, the same for everyone, cached) and
// the caller's own record there (`personal_record`, per user, never cached).
// Pure: no Deno and no network use, so the tests import this file as deployed.

export interface CatchPoint {
  latitude: number; longitude: number; month: number; year: number
  species: string | null; fly_name: string | null; fly_size: number | null
  method: string | null; depth_zone: string | null; retrieve: string | null; line_type: string | null
}
export interface DepthRetrieveRow {
  depth_zone: string; retrieve: string; line_type: string; n_catches: number; n_sessions: number
}
export interface CatchTimeRow { hour_local: number; n_catches: number }
export interface BestHours { from: number; to: number; n_catches: number }
export interface DiaryDetail {
  points: CatchPoint[]
  month_points: number
  month_flies: { fly: string; n: number }[]
  depth_retrieve: DepthRetrieveRow[]
  catch_times: CatchTimeRow[]
  best_hours: BestHours | null
  n_catches: number
  n_sessions: number
}
export interface PersonalRecord {
  n_sessions: number
  n_catches: number
  n_sessions_month: number
  n_catches_month: number
  flies: { fly: string; n: number }[]
  depths: { depth_zone: string; n: number }[]
  best_hours: BestHours | null
  blended_flies: { fly: string; score: number; own_n: number; shared_n: number }[]
  contrast: string | null
}
export interface OwnSession { id: string; session_date: string | null }
export interface OwnCatch {
  session_id: string; fly_pattern: string | null; depth_zone: string | null; event_time: string | null
}

/** Spec §4.8 option 2: how many of the angler's own catches weigh as much as everyone's evidence. */
export const BLEND_K = 10

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']
export const monthName = (month: number) => MONTHS[month - 1] ?? ''

/** Counts by name (case-insensitive, first spelling kept), most first; ties keep first-seen order. */
function tally(names: (string | null | undefined)[]): { name: string; n: number }[] {
  const m = new Map<string, { name: string; n: number }>()
  for (const raw of names) {
    const name = (raw ?? '').trim()
    if (!name) continue
    const k = name.toLowerCase()
    const e = m.get(k)
    if (e) e.n += 1
    else m.set(k, { name, n: 1 })
  }
  return [...m.values()].sort((a, b) => b.n - a.n)
}

/** The 2-hour window (hours h and h+1) with the most catches; null under 3 timed catches. */
export function bestHours(times: CatchTimeRow[]): BestHours | null {
  const byHour = new Array(24).fill(0) as number[]
  let total = 0
  for (const t of times) {
    if (!Number.isInteger(t.hour_local) || t.hour_local < 0 || t.hour_local > 23) continue
    byHour[t.hour_local] += t.n_catches ?? 0
    total += t.n_catches ?? 0
  }
  if (total < 3) return null
  let best: BestHours | null = null
  for (let h = 0; h < 23; h++) {
    const n = byHour[h] + byHour[h + 1]
    // On a tie, the window that starts on the busier hour (so it does not open on an empty one).
    if (!best || n > best.n_catches || (n === best.n_catches && byHour[h] > byHour[best.from])) {
      best = { from: h, to: h + 1, n_catches: n }
    }
  }
  return best
}

/** null when all three reads returned no rows. */
export function buildDiaryDetail(
  points: CatchPoint[], depthRows: DepthRetrieveRow[], timeRows: CatchTimeRow[], month: number,
): DiaryDetail | null {
  if (!points.length && !depthRows.length && !timeRows.length) return null
  const monthPoints = points.filter((p) => p.month === month)
  const catchTimes = timeRows
    .map((t) => ({ hour_local: t.hour_local, n_catches: t.n_catches }))
    .sort((a, b) => a.hour_local - b.hour_local)
  return {
    points,
    month_points: monthPoints.length,
    month_flies: tally(monthPoints.map((p) => p.fly_name)).slice(0, 6).map((f) => ({ fly: f.name, n: f.n })),
    depth_retrieve: depthRows.map((r) => ({
      depth_zone: r.depth_zone, retrieve: r.retrieve, line_type: r.line_type,
      n_catches: r.n_catches, n_sessions: r.n_sessions,
    })),
    catch_times: catchTimes,
    best_hours: bestHours(catchTimes),
    n_catches: depthRows.reduce((a, r) => a + (r.n_catches ?? 0), 0),
    n_sessions: depthRows.reduce((a, r) => Math.max(a, r.n_sessions ?? 0), 0),
  }
}

/** The hour (0-23) in UK local time; null for no time or an unreadable one (274). */
export function londonHour(iso: string | null | undefined): number | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(d))
  return Number.isInteger(h) ? h % 24 : null
}

const article = (name: string) => (/^[aeiou]/i.test(name) ? 'an' : 'a')
const showDepth = (d: string | null | undefined) => (d && d !== 'not_recorded' ? d : null)
function caughtOn(fly: string | null, depth: string | null): string | null {
  if (!fly && !depth) return null
  return `${fly ? `on ${article(fly)} ${fly}` : ''}${fly && depth ? ' ' : ''}${depth ? `at ${depth}` : ''}`
}

/** null when the caller has no diary session at the venue. */
export function buildPersonalRecord(
  sessions: OwnSession[], catches: OwnCatch[], month: number, detail: DiaryDetail | null,
): PersonalRecord | null {
  if (!sessions.length) return null
  const monthOf = (d: string | null) => (d ? Number(d.slice(5, 7)) : null)
  const monthSessions = new Set(sessions.filter((s) => monthOf(s.session_date) === month).map((s) => s.id))
  const ownTotal = catches.length
  const ownFlies = tally(catches.map((c) => c.fly_pattern))
  const ownDepths = tally(catches.map((c) => c.depth_zone))

  const hours = new Map<number, number>()
  for (const c of catches) {
    const h = londonHour(c.event_time)
    if (h != null) hours.set(h, (hours.get(h) ?? 0) + 1)
  }

  // Blend: with a few visits everyone's evidence leads; with many, the angler's own does.
  const shared = detail?.month_flies ?? []
  const sharedTotal = shared.reduce((a, f) => a + f.n, 0)
  const blend = new Map<string, { fly: string; own_n: number; shared_n: number }>()
  for (const f of ownFlies) blend.set(f.name.toLowerCase(), { fly: f.name, own_n: f.n, shared_n: 0 })
  for (const f of shared) {
    const k = f.fly.toLowerCase()
    const e = blend.get(k)
    if (e) e.shared_n = f.n
    else blend.set(k, { fly: f.fly, own_n: 0, shared_n: f.n })
  }
  const blended = [...blend.values()].map((e) => {
    const ownShare = ownTotal ? e.own_n / ownTotal : 0
    const sharedShare = sharedTotal ? e.shared_n / sharedTotal : 0
    const score = (ownTotal * ownShare + BLEND_K * sharedShare) / (ownTotal + BLEND_K)
    return { fly: e.fly, score: Math.round(score * 1000) / 1000, own_n: e.own_n, shared_n: e.shared_n }
  }).sort((a, b) => b.score - a.score).slice(0, 5)

  // Contrast: only when both sides have something to compare and they differ.
  let contrast: string | null = null
  if (detail && ownTotal > 0) {
    const sharedFly = detail.month_flies[0]?.fly ?? null
    const sharedDepth = showDepth(detail.depth_retrieve[0]?.depth_zone)
    const ownFly = ownFlies[0]?.name ?? null
    const ownDepth = showDepth(ownDepths[0]?.name)
    const differs = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() !== b.toLowerCase()
    if (differs(sharedFly, ownFly) || differs(sharedDepth, ownDepth)) {
      const others = caughtOn(sharedFly, sharedDepth)
      const mine = caughtOn(ownFly, ownDepth)
      if (others && mine) {
        contrast = `Others have caught ${others} this month; most of your fish here came ${mine}.`
      }
    }
  }

  return {
    n_sessions: sessions.length,
    n_catches: ownTotal,
    n_sessions_month: monthSessions.size,
    n_catches_month: catches.filter((c) => monthSessions.has(c.session_id)).length,
    flies: ownFlies.slice(0, 5).map((f) => ({ fly: f.name, n: f.n })),
    depths: ownDepths.filter((d) => d.name !== 'not_recorded').slice(0, 3).map((d) => ({ depth_zone: d.name, n: d.n })),
    best_hours: bestHours([...hours.entries()].map(([hour_local, n_catches]) => ({ hour_local, n_catches }))),
    blended_flies: blended,
    contrast,
  }
}

/** The one line of diary facts for the advice text. */
export function diaryFactsLine(detail: DiaryDetail, month: number): string {
  const parts = [`${detail.n_catches} fish from ${detail.n_sessions} sessions`]
  if (detail.month_flies.length) parts.push(`flies: ${detail.month_flies.map((f) => `${f.fly} (${f.n})`).join(', ')}`)
  const dr = detail.depth_retrieve.slice(0, 3)
    .map((r) => `${[r.depth_zone, r.retrieve, r.line_type].map((x) => (x === 'not_recorded' ? 'not recorded' : x)).join(', ')} (${r.n_catches})`)
  if (dr.length) parts.push(`depth/retrieve: ${dr.join('; ')}`)
  if (detail.best_hours) parts.push(`most catches ${detail.best_hours.from}:00-${detail.best_hours.to + 1}:00`)
  return `Diary catches at this venue in ${monthName(month)}: ${parts.join('; ')}.`
}
