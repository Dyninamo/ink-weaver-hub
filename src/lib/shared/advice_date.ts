/**
 * Advice date parser — pure, no React-Native imports so it unit-tests cleanly
 * (the RN component tree can't load under jest; see App.test.tsx ESM issue).
 *
 * Resolves the date phrase in a free-text advice question to a concrete day,
 * and reports whether the user actually specified one. The card uses
 * `explicit`/`label` to show "showing <date>" instead of silently defaulting
 * to today — the silent-fallback bug this replaced gave today's advice for a
 * "next week" question with no indication it had ignored the phrase.
 *
 * "next week"/"weekend" are ranges, not days. We resolve them to a single
 * representative day (next week → +7 same weekday; weekend → the coming
 * Saturday) and echo the phrase in `label` so the user sees what we assumed.
 */

export interface ParsedAdviceDate {
  /** Resolved YYYY-MM-DD. Defaults to today when nothing parseable. */
  iso: string;
  /** True when the user actually wrote a date phrase we recognised. */
  explicit: boolean;
  /** Human echo of the phrase, e.g. "next week", "Saturday", "21 June".
   *  Empty string when defaulted. */
  label: string;
  /** Whole days from today (date-only). Negative for past dates. */
  daysAhead: number;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_LABEL = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

function addDays(d: Date, n: number): Date { const r = new Date(d); r.setDate(r.getDate() + n); return r; }

/** Local-date YYYY-MM-DD (NOT toISOString, which is UTC and can roll the day
 *  near midnight for a UK user). */
function fmt(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Today (or `d`) as a local YYYY-MM-DD. Use this, not
 *  `toISOString().slice(0, 10)`, which is the UTC date and is yesterday
 *  between 00:00 and 01:00 BST. */
export function localIsoDate(d: Date = new Date()): string {
  return fmt(d);
}

// Month words, whole-word only: "jun" or "june" but not "junction", "dec" or
// "december" but not "decent".
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY_MONTH_RE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`, 'i');
const MONTH_DAY_RE = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i');

/** A day-and-month with no year means the NEXT such day: "21 June" asked in
 *  November is next June, not five months ago. A few days' grace keeps "3
 *  Nov" asked on the 5th as this year (a recap, not a 360-day forecast).
 *  Returns null for an impossible date (31 Feb). */
function upcoming(today: Date, mo: number, d: number): Date | null {
  const make = (y: number) => {
    const dt = new Date(y, mo, d);
    return dt.getMonth() === mo && dt.getDate() === d ? dt : null;
  };
  const thisYear = make(today.getFullYear());
  if (!thisYear) return make(today.getFullYear() + 1);
  const ago = Math.round((dayOnly(today).getTime() - thisYear.getTime()) / 86_400_000);
  return ago > PAST_GRACE_DAYS ? make(today.getFullYear() + 1) : thisYear;
}
const PAST_GRACE_DAYS = 7;

function dayOnly(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

function diffDays(target: string, today: Date): number {
  const t = dayOnly(today).getTime();
  const [y, m, d] = target.split('-').map(Number);
  const tg = new Date(y, m - 1, d).getTime();
  return Math.round((tg - t) / 86_400_000);
}

/** Days until the next occurrence of `targetDow` (0=Sun..6=Sat), 1..7.
 *  Always in the future (today's weekday → +7). */
function daysToNext(todayDow: number, targetDow: number): number {
  let diff = targetDow - todayDow;
  if (diff <= 0) diff += 7;
  return diff;
}

function build(iso: string, explicit: boolean, label: string, today: Date): ParsedAdviceDate {
  return { iso, explicit, label, daysAhead: diffDays(iso, today) };
}

/**
 * Parse the date out of an advice question.
 * @param text  the raw question
 * @param today injectable for deterministic tests; defaults to now.
 */
export function parseAdviceDate(text: string, today: Date = new Date()): ParsedAdviceDate {
  const lower = text.toLowerCase();
  const dow = today.getDay();

  // ── Explicit relative offsets ──
  if (/\b(today|tonight|this\s+morning|this\s+afternoon|this\s+evening)\b/.test(lower)) {
    return build(fmt(today), true, 'today', today);
  }
  if (/\bday\s+after\s+tomorrow\b/.test(lower)) {
    return build(fmt(addDays(today, 2)), true, 'the day after tomorrow', today);
  }
  if (/\btomorrow\b/.test(lower)) {
    return build(fmt(addDays(today, 1)), true, 'tomorrow', today);
  }

  // "in 3 days" / "in 2 weeks" / "3 days time" / "a fortnight"
  const inDays = /\bin\s+(\d{1,2})\s+days?\b|\b(\d{1,2})\s+days?\s+(?:time|from now)\b/.exec(lower);
  if (inDays) {
    const n = parseInt(inDays[1] ?? inDays[2], 10);
    return build(fmt(addDays(today, n)), true, `in ${n} day${n === 1 ? '' : 's'}`, today);
  }
  if (/\b(a\s+)?fortnight\b/.test(lower)) {
    return build(fmt(addDays(today, 14)), true, 'in a fortnight', today);
  }
  const inWeeks = /\bin\s+(\d{1,2})\s+weeks?\b|\b(\d{1,2})\s+weeks?\s+(?:time|from now)\b/.exec(lower);
  if (inWeeks) {
    const n = parseInt(inWeeks[1] ?? inWeeks[2], 10);
    return build(fmt(addDays(today, n * 7)), true, `in ${n} week${n === 1 ? '' : 's'}`, today);
  }

  // ── Weekend phrases (before the weekday loop; "weekend" isn't a weekday) ──
  // Resolve to the coming Saturday; "next weekend" → the Saturday after.
  if (/\bweekend\b/.test(lower)) {
    const toSat = daysToNext(dow, 6);
    const nextWeekend = /\bnext\s+weekend\b/.test(lower);
    const offset = nextWeekend ? toSat + 7 : toSat;
    return build(fmt(addDays(today, offset)), true, nextWeekend ? 'next weekend' : 'this weekend', today);
  }

  // ── "next week" / "this week" (before the weekday loop) ──
  if (/\bnext\s+week\b/.test(lower)) {
    // +7 from today (same weekday next week) — a representative mid-week day.
    return build(fmt(addDays(today, 7)), true, 'next week', today);
  }
  if (/\bthis\s+week\b/.test(lower)) {
    return build(fmt(today), true, 'this week', today);
  }

  // ── Named weekday, optional this/next prefix ──
  for (let i = 0; i < DAY_NAMES.length; i++) {
    const name = DAY_NAMES[i].toLowerCase();
    const re = new RegExp(`\\b(this\\s+|next\\s+)?${name}\\b`);
    const m = re.exec(lower);
    if (m) {
      let diff = daysToNext(dow, i);
      // "next <day>" means the occurrence in the following week if the plain
      // next occurrence is within this week.
      if (m[1]?.trim() === 'next' && diff < 7) diff += 7;
      return build(fmt(addDays(today, diff)), true, DAY_NAMES[i], today);
    }
  }

  // ── ISO date ──
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) {
    return build(iso[0], true, iso[0], today);
  }

  // ── "12 Jun" / "Jun 12" (next occurrence) ──
  const dm = DAY_MONTH_RE.exec(text);
  const md = dm ? null : MONTH_DAY_RE.exec(text);
  const hit = dm ? { d: dm[1], m: dm[2] } : md ? { d: md[2], m: md[1] } : null;
  if (hit) {
    const d = parseInt(hit.d, 10);
    const mo = MONTHS.indexOf(hit.m.toLowerCase().slice(0, 3));
    const dt = mo >= 0 && d >= 1 && d <= 31 ? upcoming(today, mo, d) : null;
    if (dt) {
      return build(fmt(dt), true, `${d} ${MONTH_LABEL[mo]}`, today);
    }
  }

  // ── Nothing recognised → default to today, NOT explicit ──
  return build(fmt(today), false, '', today);
}

/** Pretty "Wednesday 10 June" for a YYYY-MM-DD (no year — cards are near-term). */
export function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES[dt.getDay()]} ${d} ${MONTH_LABEL[m - 1]}`;
}

/** How long ago `thenMs` was, for "saved 3 h ago" notes on cached data:
 *  "under a minute", "12 min", "3 h", "2 days". Clock skew (a time in the
 *  future) reads as "under a minute" rather than a negative age. */
export function ageLabel(thenMs: number, nowMs: number = Date.now()): string {
  const mins = Math.floor((nowMs - thenMs) / 60_000);
  if (mins < 1) return 'under a minute';
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

/** Open-Meteo forecast horizon (days). Beyond this we skip live weather and
 *  fall back to seasonal guidance. */
export const FORECAST_HORIZON_DAYS = 14;
