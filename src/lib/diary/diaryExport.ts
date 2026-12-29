/**
 * The angler's diary as files they can keep (FEATURE_PLAN_2027 F1 / Wave 0):
 * CSV of catches, CSV of sessions, GPX of a session's trail with its catches
 * as waypoints. Pure string builders; the screen hands the text to the
 * phone's share sheet. Also the plain way to honour the privacy policy's
 * "a copy of your diary".
 */
import { DiarySession, ukClock } from './diaryModel';

function cell(v: string | number | boolean | null | undefined): string {
  if (v == null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (cells: (string | number | boolean | null | undefined)[]) => cells.map(cell).join(',');

export const CATCH_HEADER = [
  'date', 'time', 'water', 'species', 'weight_lb', 'length_in', 'fly', 'hook_size', 'position',
  'retrieve', 'depth', 'kept_or_released', 'latitude', 'longitude', 'session_id',
];

export function catchesCsv(sessions: DiarySession[]): string {
  const lines = [CATCH_HEADER.join(',')];
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sorted) {
    for (const e of s.events) {
      if (e.type !== 'catch') continue;
      lines.push(row([
        s.date, ukClock(e.at), s.venueName, e.species,
        e.weightLb != null ? Math.round(e.weightLb * 100) / 100 : null, e.lengthIn,
        e.fly, e.flySize, e.position, e.retrieve, e.depthZone,
        e.kept == null ? null : e.kept ? 'kept' : 'released',
        e.lat != null ? e.lat.toFixed(6) : null, e.lon != null ? e.lon.toFixed(6) : null, s.id,
      ]));
    }
  }
  return lines.join('\r\n') + '\r\n';
}

export const SESSION_HEADER = ['date', 'water', 'start', 'end', 'minutes', 'catches', 'lost', 'blanks', 'session_id'];

export function sessionsCsv(sessions: DiarySession[]): string {
  const lines = [SESSION_HEADER.join(',')];
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const n = (t: string) => s.events.filter(e => e.type === t).length;
    lines.push(row([
      s.date, s.venueName, ukClock(s.startedAt), ukClock(s.endedAt),
      s.durationMin, n('catch'), n('lost'), n('blank'), s.id,
    ]));
  }
  return lines.join('\r\n') + '\r\n';
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** GPX 1.1: the trail as a track, each positioned catch as a waypoint. Null when there is nothing to draw. */
export function sessionGpx(s: DiarySession): string | null {
  const wpts = s.events.filter(e => e.type === 'catch' && e.lat != null && e.lon != null);
  if (!s.trail.length && !wpts.length) return null;
  const name = xml(`${s.venueName ?? 'Session'} ${s.date}`);
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="It\'s Catching" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${name}</name></metadata>`,
  ];
  for (const e of wpts) {
    const label = xml([e.species ?? 'Catch', e.fly ? `on ${e.fly}` : ''].filter(Boolean).join(' '));
    out.push(`  <wpt lat="${e.lat!.toFixed(6)}" lon="${e.lon!.toFixed(6)}">` +
      (e.at ? `<time>${xml(e.at)}</time>` : '') + `<name>${label}</name></wpt>`);
  }
  if (s.trail.length) {
    out.push(`  <trk><name>${name}</name><trkseg>`);
    for (const p of s.trail) out.push(`    <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${xml(p.at)}</time></trkpt>`);
    out.push('  </trkseg></trk>');
  }
  out.push('</gpx>');
  return out.join('\n') + '\n';
}
