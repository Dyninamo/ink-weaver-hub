/**
 * Master's file (the phone's src/lib/diary/diaryModel.ts without its phone-only parts:
 * fromEvent, fromSessionState, mergeDiary and their imports). Copied unchanged; never edit here.
 *
 * One shape for "a session in my diary", whichever way it reached the phone:
 * the phone's own session files (SessionState) or the angler's rows on
 * Supabase (sessions logged on the web app, or on another phone).
 *
 * Every personal feature (My stats, What worked for me, the season recap,
 * export, the fly-box check) reads this shape and nothing else, so each of
 * them is a view over one tested calculation (FEATURE_PLAN_2027 F1).
 */

export type DiaryEventType = 'catch' | 'lost' | 'blank' | 'change' | 'rod_change';

export interface DiaryEvent {
  id: string;
  type: DiaryEventType;
  at: string | null;            // ISO time of the event
  species: string | null;
  weightLb: number | null;
  lengthIn: number | null;
  fly: string | null;           // base pattern name as logged
  flySize: number | null;
  position: string | null;      // point / middle / top / d1..
  retrieve: string | null;
  depthZone: string | null;
  kept: boolean | null;         // null = not recorded
  lat: number | null;
  lon: number | null;
}

export interface TrailPoint { lat: number; lon: number; at: string }

export interface DiarySession {
  id: string;
  venueId: string | null;
  venueName: string | null;
  date: string;                 // YYYY-MM-DD, UK local
  startedAt: string | null;
  endedAt: string | null;
  durationMin: number | null;
  events: DiaryEvent[];
  trail: TrailPoint[];          // empty for sessions read from Supabase
  origin: 'phone' | 'server';
}

/** Group key for "the same water": the venue id when known, else its name. */
export function waterKey(s: Pick<DiarySession, 'venueId' | 'venueName'>): string {
  if (s.venueId) return `id:${s.venueId}`;
  return `name:${(s.venueName ?? 'Unknown').trim().toLowerCase()}`;
}

function minutesBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const d = (Date.parse(b) - Date.parse(a)) / 60000;
  return Number.isFinite(d) && d >= 0 ? Math.round(d) : null;
}

/** The columns `fromRemote` needs (fishing_sessions / session_events). */
export const REMOTE_SESSION_COLUMNS =
  'id, venue_id, venue_name, session_date, start_time, end_time, duration_minutes';
export const REMOTE_EVENT_COLUMNS =
  'id, session_id, event_type, event_time, species, weight_lb, weight_oz, length_inches, fly_pattern, ' +
  'fly_size, rig_position, dropper_position, retrieve, depth_zone, kept_released, latitude, longitude, sort_order';

export interface RemoteSessionRow {
  id: string; venue_id: string | null; venue_name: string | null; session_date: string;
  start_time: string | null; end_time: string | null; duration_minutes: number | null;
}
export interface RemoteEventRow {
  id: string; event_type: string; event_time: string | null; species: string | null;
  weight_lb: number | null; weight_oz: number | null; length_inches: number | null;
  fly_pattern: string | null; fly_size: number | null; rig_position: string | null;
  dropper_position?: string | null; retrieve: string | null; depth_zone: string | null;
  kept_released: string | null; latitude: number | null; longitude: number | null; sort_order: number;
}

const KNOWN: DiaryEventType[] = ['catch', 'lost', 'blank', 'change', 'rod_change'];

function normaliseType(t: string): DiaryEventType | null {
  const x = t.toLowerCase().replace(/[\s-]+/g, '_');
  if (x === 'got_away') return 'lost';
  return (KNOWN as string[]).includes(x) ? (x as DiaryEventType) : null;
}

/** start_time may be a full ISO stamp or a bare time on session_date. */
function remoteInstant(date: string, t: string | null): string | null {
  if (!t) return null;
  if (t.includes('T')) return t;
  return `${date}T${t.length === 5 ? `${t}:00` : t}`;
}

export function fromRemote(row: RemoteSessionRow, events: RemoteEventRow[]): DiarySession {
  const startedAt = remoteInstant(row.session_date, row.start_time);
  const endedAt = remoteInstant(row.session_date, row.end_time);
  const out: DiaryEvent[] = [];
  for (const e of [...events].sort((a, b) => a.sort_order - b.sort_order)) {
    const type = normaliseType(e.event_type);
    if (!type) continue;
    const lb = e.weight_lb == null && e.weight_oz == null ? null : (e.weight_lb ?? 0) + (e.weight_oz ?? 0) / 16;
    out.push({
      id: e.id, type, at: e.event_time,
      species: e.species, weightLb: lb, lengthIn: e.length_inches,
      fly: e.fly_pattern, flySize: e.fly_size, position: e.dropper_position ?? e.rig_position,
      retrieve: e.retrieve, depthZone: e.depth_zone,
      kept: e.kept_released == null ? null : e.kept_released.toLowerCase() === 'kept',
      lat: e.latitude, lon: e.longitude,
    });
  }
  return {
    id: row.id, venueId: row.venue_id, venueName: row.venue_name, date: row.session_date,
    startedAt, endedAt,
    durationMin: row.duration_minutes ?? minutesBetween(startedAt, endedAt),
    events: out, trail: [], origin: 'server',
  };
}

/** HH:MM on the UK clock (BST in summer) for an ISO instant; '' when unreadable. */
export function ukClock(iso: string | null): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/London',
  }).format(new Date(t));
}
