/**
 * Plan engine for the eight-season tactical plans: a port of master's reference
 * scripts/advise/plan_engine.py, pinned by the same cases (config/plan_engine_cases.json,
 * __tests__/plan_engine.test.ts). The same file is get-venue-advice's
 * supabase/functions/_shared/plan_engine.ts (Lovable 309): no imports, so it runs in
 * Deno and in Hermes unchanged. Change the Python first, regenerate the cases, then both copies.
 *
 * Parity rules: every rounding is floor(x + 0.5) (Math.round); times are whole minutes after
 * UK local midnight. The UK offset is computed from the clock-change rule (BST from the last
 * Sunday of March to the last Sunday of October), not from Intl, whose time zone support
 * Hermes does not guarantee. The sun uses the calendar date; the season bucket and day_from
 * use the latitude-shifted date; seasons (open_for) always use the calendar date.
 */

export type Anchors = Record<string, number>;
export interface PlanFacts {
  lat: number;
  lon: number;
  altitude_ft?: number | null;
  kind: string;
  opens?: string[] | string | null;
  closes?: string[] | null;
  species?: string[] | null;
  seasons?: Record<string, [string, string]> | null;
  method_bans?: string[] | null;
  single_fly?: boolean | number | null;
  boats?: boolean | number | null;
}
export interface PlanMeta {
  window: { from: string; to: string };
  flies?: string[];
  requires?: {
    open_for?: 'trout' | 'brown_trout' | 'grayling' | 'any';
    species?: string;
    method_allowed?: string[];
    access?: string;
    day_from?: number;
    day_to?: number;
  };
  optional?: { method: string; flies?: string[] }[];
  team?: boolean;
}
export type PlanRowTemplate = [string, string, string, string, string, PlanMeta?];
export interface PlanDoc {
  season_buckets: Record<string, number[]>;
  plans: Record<string, PlanRowTemplate[]>;
  kind_defaults?: Record<string, { assume_open?: string | null; assume_close?: string | null }>;
}
export interface DayPlanRow {
  slot: number;
  from: string;
  to: string;
  label: string;
  rig: string;
  flies_text: string;
  where: string;
  why: string;
  flies: string[];
  notes: string[];
}
export interface DayPlan {
  kind: string;
  effective_date: string;
  season: string;
  fishable: [string, string];
  rows: DayPlanRow[];
  message: string | null;
}

const MIN_WINDOW = 45;
const TROUT = ['brown_trout', 'rainbow_trout'];
const DAY_MS = 86400000;

export function jround(x: number): number {
  return Math.floor(x + 0.5);
}

// ---------------------------------------------------------------- dates (UTC-noon-free: plain Y-M-D)

interface YMD { y: number; m: number; d: number }
const parseDate = (s: string): YMD => {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
};
const toUtc = (x: YMD): number => Date.UTC(x.y, x.m - 1, x.d);
const fromUtc = (t: number): YMD => {
  const dt = new Date(t);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};
const pad2 = (n: number): string => (n < 10 ? '0' : '') + n;
const iso = (x: YMD): string => `${x.y}-${pad2(x.m)}-${pad2(x.d)}`;
const addDays = (x: YMD, n: number): YMD => fromUtc(toUtc(x) + n * DAY_MS);

export function seasonBucket(month: number, buckets: Record<string, number[]>): string {
  for (const name of Object.keys(buckets)) {
    if (!name.startsWith('_') && buckets[name].includes(month)) return name;
  }
  throw new Error(`month ${month} is in no season bucket`);
}

export function shiftDays(lat: number, altitudeFt: number): number {
  return Math.max(-14, Math.min(28, jround(4 * (lat - 52.5) + 4 * (altitudeFt / 400))));
}

export function effectiveDate(date: string, lat: number, altitudeFt: number): string {
  const x = parseDate(date);
  const s = shiftDays(lat, altitudeFt);
  if (x.m >= 2 && x.m <= 7) return iso(addDays(x, -s));
  if (x.m >= 8 && x.m <= 11) return iso(addDays(x, s));
  return date;
}

export function inSeason(date: string, openClose: [string, string]): boolean {
  const [o, c] = openClose;
  const md = date.slice(5);
  return o <= c ? o <= md && md <= c : md >= o || md <= c;
}

// ---------------------------------------------------------------- sun

function lastSunday(y: number, m: number): number {
  const last = new Date(Date.UTC(y, m, 0)); // day 0 of the next month = last day of m
  return last.getUTCDate() - last.getUTCDay();
}

/** Minutes the UK is ahead of UTC at 00:00 UTC on this date (0 or 60). */
export function ukOffsetMinutes(x: YMD): number {
  const t = toUtc(x);
  const bstStart = Date.UTC(x.y, 2, lastSunday(x.y, 3));  // clocks go forward 01:00 UTC that day
  const bstEnd = Date.UTC(x.y, 9, lastSunday(x.y, 10));   // and back 01:00 UTC that day
  return t > bstStart && t <= bstEnd ? 60 : 0;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

export function sunAnchors(lat: number, lon: number, date: string): Anchors {
  const x = parseDate(date);
  const n = Math.round((toUtc(x) - Date.UTC(x.y, 0, 1)) / DAY_MS) + 1;
  const g = ((2 * Math.PI) / 365) * (n - 1);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const offset = ukOffsetMinutes(x);
  const local = (utcMinutes: number): number => jround(utcMinutes) + offset;
  const out: Anchors = { solar_noon: local(720 - 4 * lon - eqt) };
  const pairs: [number, string, string][] = [[90.833, 'sunrise', 'sunset'], [96.0, 'civil_dawn', 'civil_dusk']];
  for (const [zen, up, down] of pairs) {
    const cosH = Math.cos(rad(zen)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
    if (Math.abs(cosH) > 1) { // no civil night in a Scottish June
      out[up] = 0;
      out[down] = 24 * 60 - 1;
      continue;
    }
    const ha = deg(Math.acos(cosH));
    out[up] = local(720 - 4 * (lon + ha) - eqt);
    out[down] = local(720 - 4 * (lon - ha) - eqt);
  }
  return out;
}

export const hhmm = (m: number): string => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;

export function parseTime(s: string, anchors: Anchors): number {
  if (/^\d{1,2}:\d{2}$/.test(s)) {
    const [h, mi] = s.split(':').map(Number);
    return h * 60 + mi;
  }
  const m = /^([a-z_]+)([+-]\d+)?$/.exec(s);
  if (!m || !(m[1] in anchors)) throw new Error(`unknown time or anchor '${s}'`);
  return anchors[m[1]] + Number(m[2] ?? 0);
}

// ---------------------------------------------------------------- the plan

type Work = { slot: number; start: number; end: number; r: PlanRowTemplate; notes: string[]; flies: string[] };

const QUARRIES: Record<string, string[]> = {
  trout: TROUT, brown_trout: ['brown_trout'], grayling: ['grayling'], any: [...TROUT, 'grayling'],
};

// what an angler reads for each method code (re-audit 2026-12-11: raw codes were on screen)
export const METHOD_WORDS: Record<string, string> = {
  buoyant_lure: 'boobies', buoyant_on_sinker: 'boobies on a sinking line',
  tandem_lure: 'tandem or double-hook lures', indicator: 'indicators',
  french_leader: 'a French leader', dapping: 'dapping', nymph: 'nymphs',
};
export const methodWords = (m: string): string => METHOD_WORDS[m] ?? m.replace(/_/g, ' ');

export function dayPlan(doc: PlanDoc, facts: PlanFacts, date: string): DayPlan {
  const kind = facts.kind;
  const { lat, lon } = facts;
  const alt = facts.altitude_ft || 0;
  const effStr = effectiveDate(date, lat, alt);
  const eff = parseDate(effStr);
  const season = seasonBucket(eff.m, doc.season_buckets);
  const template = doc.plans[`${kind}__${season}`] ?? [];

  const sun = sunAnchors(lat, lon, date);
  const defaults = doc.kind_defaults?.[kind] ?? {};
  const hoursKnown = facts.opens != null;
  let opens: string[] | string = facts.opens || (defaults.assume_open ? [defaults.assume_open] : []);
  if (typeof opens === 'string') opens = [opens];
  const anchors: Anchors = { ...sun };
  anchors.open = opens.length ? Math.max(...opens.map((o) => parseTime(o, sun))) : sun.civil_dawn;
  const closes = facts.closes || (defaults.assume_close ? [defaults.assume_close] : []);
  anchors.close = closes.length ? Math.min(...closes.map((c) => parseTime(c, sun))) : sun.civil_dusk;
  const lo = Math.max(anchors.open, sun.civil_dawn);
  const hi = Math.min(anchors.close, sun.civil_dusk);

  const bans = facts.method_bans;
  const species = facts.species;
  const seasons = facts.seasons;
  const banned = new Set(bans ?? []);
  if (banned.has('buoyant_lure')) banned.add('buoyant_on_sinker');

  const kept: Work[] = [];
  const droppedRule: Work[] = [];
  template.forEach((r, slot) => {
    const meta: PlanMeta = (r.length > 5 && r[5]) || ({ window: { from: '', to: '' } } as PlanMeta);
    const req = meta.requires ?? {};
    const notes: string[] = [];
    let flies = [...(meta.flies ?? [])];
    const start = parseTime(meta.window.from, anchors);
    const end = parseTime(meta.window.to, anchors);
    let ok = true;
    if (req.open_for) {
      const known = QUARRIES[req.open_for].filter((s) => seasons && seasons[s]).map((s) => seasons![s]);
      if (!known.length) notes.push('check the season');
      else if (!known.some((oc) => inSeason(date, oc))) ok = false;
    }
    if (req.species && (species == null || !species.includes(req.species))) ok = false;
    for (const m of req.method_allowed ?? []) {
      if (bans == null) notes.push(`check the fishery's rules on ${methodWords(m)}`);
      else if (banned.has(m)) ok = false;
    }
    if (req.access === 'boat' && !facts.boats) ok = false;
    if (req.day_from != null && eff.d < req.day_from) ok = false;
    if (req.day_to != null && eff.d > req.day_to) ok = false;
    for (const o of meta.optional ?? []) {
      if (bans == null) notes.push(`check the fishery's rules on ${methodWords(o.method)}`);
      else if (banned.has(o.method)) {
        const drop = o.flies ?? [];
        flies = flies.filter((f) => !drop.includes(f));
        notes.push(`Not allowed here: ${methodWords(o.method)}. Use the other option in this slot.`);
      }
    }
    if (meta.team && facts.single_fly) notes.push('single fly here: fish the first fly named');
    (ok ? kept : droppedRule).push({ slot, start, end, r, notes, flies });
  });

  // clip to the fishable day; a row under 45 minutes goes
  const rows: Work[] = [];
  let closedEarly: Work | null = null;
  for (const k of kept) {
    const a = Math.max(k.start, lo);
    const b = Math.min(k.end, hi);
    if (b - a < MIN_WINDOW) {
      if (k.end > hi) closedEarly = k;
      continue;
    }
    k.start = a;
    k.end = b;
    rows.push(k);
  }
  // a row dropped for a rule leaves no hole: the earlier row runs on to its end
  for (const dr of droppedRule) {
    const before = rows.filter((k) => k.end <= dr.start + 1 && k.slot < dr.slot);
    const after = rows.filter((k) => k.start >= dr.end - 1 && k.slot > dr.slot);
    if (before.length && after.length) {
      const prev = before.reduce((p, k) => (k.end > p.end ? k : p));
      prev.end = Math.min(Math.max(prev.end, Math.min(dr.end, hi)), Math.min(...after.map((k) => k.start)));
    }
  }
  rows.sort((p, q) => p.start - q.start || p.slot - q.slot);
  if (closedEarly && rows.length) rows[rows.length - 1].notes.push(`last 20 minutes before closing: ${closedEarly.r[0]}`);
  if (rows.length && !hoursKnown && !kind.startsWith('river')) rows[0].notes.unshift('check opening hours'); // rivers: dawn to dusk
  const seenChecks = new Set<string>(); // a "check ..." note once per day, on its first row
  for (const k of rows) {
    k.notes = k.notes.filter((n) => {
      if (!n.startsWith('check ')) return true;
      if (seenChecks.has(n)) return false;
      seenChecks.add(n);
      return true;
    });
  }

  const out: DayPlanRow[] = rows.map((k) => ({
    slot: k.slot, from: hhmm(k.start), to: hhmm(k.end),
    label: `${hhmm(k.start)} - ${hhmm(k.end)}\n${k.r[0]}`, rig: k.r[1], flies_text: k.r[2],
    where: k.r[3], why: k.r[4], flies: k.flies, notes: k.notes,
  }));
  return {
    kind, effective_date: effStr, season, fishable: [hhmm(lo), hhmm(hi)], rows: out,
    message: out.length ? null : 'No plan for this date: closed, or nothing in season here',
  };
}
