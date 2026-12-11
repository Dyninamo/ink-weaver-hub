/**
 * Free-text venue matching for the "Ask your ghillie" advice query.
 *
 * Pure (no React-Native imports) so it unit-tests under jest. Moved out of
 * components/AdviceQuery.tsx on 2026-11-10 together with two fixes:
 *
 *  - Every pass matches WHOLE WORDS. The old substring match let the short
 *    river names in venues.json (Dee, Usk, Neath, Taff…) fire inside ordinary
 *    words: "grafham at dusk" returned River Usk, "fishing deep at rutland"
 *    returned Dee.
 *  - Short names of the big waters ("Rutland" for Rutland Water, "Grafham",
 *    "Draycote") are derived from venues.json and resolve BEFORE the
 *    county/filler stripping. "rutland" is also a county word, so it used to
 *    be stripped and the question fell through to generic river advice.
 *
 * 2026-11-17: a single leftover word used to win if it was a whole word in ANY
 * venue name, so ordinary questions were answered with a venue card ("best dry
 * flies for brown trout" → a Tees club; "hot sunny day" → "Great day at
 * Lyepole (Lugg)"). A single word now has to be distinctive — not a common
 * English/angling word (./queryStopwords) — and, when the question also names
 * a water type, unambiguous. See extractVenueName.
 */
import { isCommonQueryWord } from './queryStopwords';

// Shared by both apps (docs/ADVICE_SCREEN_SPEC.md section 3): the venue list comes from the
// caller (phone: venues.json via ./venueQuery; PWA: its listed venues), never from an import.
export type VenueName = { name: string };
let VENUES: VenueName[] = [];
let IDX: VenueIndex | null = null;
/** Set the listed venues the matcher works on. Call before matching; again when the list changes. */
export function setVenueList(list: readonly VenueName[]): void {
  VENUES = list.map(v => ({ name: v.name }));
  IDX = null;
}
type VenueIndex = {
  MATCH_TERMS: { term: string; venue: string }[];
  SORTED_VENUES: VenueName[];
  VENUE_BY_LOWER_NAME: Map<string, string>;
  VENUES_BY_WORD: Map<string, string[]>;
};
function idx(): VenueIndex {
  if (!IDX) IDX = buildIndex();
  return IDX;
}

/** Levenshtein edit distance — small two-row DP, used by the fuzzy venue
 *  pass to forgive STT mishearings (e.g. "pittsford" → "Pitsford"). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

// Words that describe a water TYPE rather than name a venue. Stripped before
// fuzzy matching so "chalkstream Norfolk" doesn't false-positive on a venue
// like "Meon Springs (Chalkstream)".
export const WATER_TYPE_WORDS = new Set([
  'chalkstream', 'chalkstreams', 'chalk', 'stream', 'streams',
  'freestone', 'freestones', 'limestone', 'limestones', 'spate',
  'river', 'rivers', 'brook', 'beck',
  'water', 'waters', 'stillwater', 'stillwaters',
  'reservoir', 'reservoirs', 'lake', 'lakes',
  'loch', 'lochs', 'lough', 'loughs', 'llyn',
  'tarn', 'tarns', 'pool', 'pools', 'fishery', 'fisheries', 'pond', 'ponds', 'lochan',
]);

// Counties / regions — never used to disambiguate a venue; they feed the
// generic-fallback path.
//
// Not here on purpose: `down`, `wear`, `tyne`, `tees`. They are ordinary words
// or rivers first ("when the sun goes down" was answered with generic advice
// for County Down; "what to wear" for a county called Wear). The counties are
// still recognised from their full names — see COUNTY_PHRASES.
export const COUNTY_WORDS = new Set([
  'norfolk', 'suffolk', 'essex', 'kent', 'sussex', 'surrey', 'hampshire',
  'dorset', 'devon', 'cornwall', 'somerset', 'wiltshire', 'berkshire',
  'oxfordshire', 'buckinghamshire', 'hertfordshire', 'bedfordshire',
  'cambridgeshire', 'northamptonshire', 'leicestershire', 'rutland',
  'lincolnshire', 'nottinghamshire', 'derbyshire', 'staffordshire',
  'shropshire', 'herefordshire', 'worcestershire', 'warwickshire',
  'gloucestershire', 'cheshire', 'lancashire', 'yorkshire', 'cumbria',
  'durham', 'northumberland',
  'powys', 'gwynedd', 'ceredigion', 'pembrokeshire', 'carmarthenshire',
  'monmouthshire', 'denbighshire', 'flintshire', 'wrexham', 'conwy',
  'glamorgan', 'gwent',
  'highland', 'highlands', 'borders', 'lothian', 'fife', 'angus',
  'aberdeen', 'aberdeenshire', 'perthshire', 'argyll', 'stirling',
  'antrim', 'fermanagh', 'tyrone', 'derry', 'armagh',
]);

/** Counties that are only safe to recognise as a phrase. */
const COUNTY_PHRASES: { re: RegExp; county: string }[] = [
  { re: /\bcounty\s+down\b/i, county: 'Down' },
  { re: /\btyne\s+(?:and|&)\s+wear\b/i, county: 'Tyne and Wear' },
];

const FILLER_WORDS = new Set([
  'provide', 'give', 'get', 'show', 'tell', 'want', 'need',
  'what', 'which', 'where', 'when', 'how',
  'best', 'good', 'top',
  'advice', 'tips', 'fishing', 'fish', 'flies', 'fly',
  'for', 'on', 'at', 'in', 'the', 'a', 'an', 'my', 'me', 'please',
  'tomorrow', 'today', 'now',
  'friday', 'saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday',
  'this', 'next',
  'and', 'or', 'with',
]);

const GENERIC_WORDS = new Set([...FILLER_WORDS, ...WATER_TYPE_WORDS]);
const DROPPABLE_WORDS = new Set([...GENERIC_WORDS, ...COUNTY_WORDS]);

/** Lower-case words of a question. Punctuation is a separator ("wye?" is
 *  "wye"), a possessive is dropped ("what's" → "what") and any other
 *  apostrophe closed up ("don't" → "dont"). */
function queryWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Words left once filler, water-type and county words are removed. */
function contentWords(text: string): string[] {
  return queryWords(text).filter(w => w.length >= 3 && !DROPPABLE_WORDS.has(w));
}

/** A word that could name a venue by itself: not filler/water-type/county,
 *  not a common English or angling word, not a bare number. */
function isDistinctive(word: string): boolean {
  return word.length >= 3
    && !DROPPABLE_WORDS.has(word)
    && !/^\d+$/.test(word)
    && !isCommonQueryWord(word);
}

export function stripDroppable(text: string): string {
  return contentWords(text).join(' ');
}

/** What is left of a question that could be the NAME of a water — used to
 *  decide whether an unmatched question is worth logging as a venue request.
 *  Null when nothing but ordinary words remain ("Should I fish deeper or
 *  shallower?" used to be logged as the venue "Should Deeper Shallower?"). */
export function venueLikeRemainder(text: string): string | null {
  const words = contentWords(text).filter(isDistinctive);
  return words.length > 0 ? words.join(' ') : null;
}

export function titleCase(s: string): string {
  return s.split(/\s+/).map(w => w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when `needle` occurs in `haystack` as whole word(s), case-insensitive.
 *  A boundary is any non-alphanumeric character or the string edge. */
export function containsWords(haystack: string, needle: string): boolean {
  const n = needle.trim();
  if (!n) return false;
  return new RegExp(`(^|[^a-z0-9])${escapeRe(n.toLowerCase())}($|[^a-z0-9])`).test(haystack.toLowerCase());
}

/** A venue's name without its parenthetical qualifier: "Meon Springs
 *  (Chalkstream)" → "Meon Springs". */
function principalName(name: string): string {
  return name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

// Trailing words that describe the business rather than name the water:
// "New Mills Trout Fishery" is "New Mills", "Nine Oaks Angling and Holiday
// Centre" is "Nine Oaks".
const DESCRIPTOR_WORDS = new Set([
  'water', 'waters', 'reservoir', 'reservoirs', 'lake', 'lakes',
  'trout', 'fly', 'game', 'coarse', 'fishery', 'fisheries', 'fishing', 'angling',
  'club', 'association', 'society', 'centre', 'holiday', 'and', 'ltd', 'llp',
]);
// A short name made only of these is a region, not a venue ("South Wales
// Fishing Society" must not answer "fishing in south wales").
const REGION_WORDS = new Set([
  'north', 'south', 'east', 'west', 'mid', 'central',
  'wales', 'scotland', 'england', 'ireland',
]);

/** Short names a venue may be asked for by: its name without the
 *  parenthetical, without a leading "The", and without trailing descriptors. */
function shortNamesFor(name: string): string[] {
  const out = new Set<string>();
  const principal = principalName(name).toLowerCase();
  out.add(principal);
  const noThe = principal.replace(/^the\s+/, '');
  out.add(noThe);
  const words = noThe.split(' ');
  while (words.length > 1 && DESCRIPTOR_WORDS.has(words[words.length - 1].replace(/[^a-z0-9]/g, ''))) {
    words.pop();
  }
  out.add(words.join(' ').replace(/[\s,&-]+$/, ''));
  out.delete(name.toLowerCase());
  return [...out];
}

/** Match candidates: every venue's full name, plus its short names ("Rutland"
 *  for Rutland Water, "New Mills" for New Mills Trout Fishery, "Llyn Padarn"
 *  for Llyn Padarn (SGLL Fishing Society)) when the short name isn't itself
 *  another venue's full name. Longest first, so "River Usk" beats "Usk".
 *  Left out: names that are only a generic word ("Lakes" — "best lakes in
 *  Yorkshire" is not a venue), and a ONE-word short name that is shared by
 *  several venues or is a common word ("Rising" for The Rising Fishery).
 *  These are the only way a name made entirely of common words can match —
 *  as a whole phrase ("paper mill"), never word by word. */
function buildIndex(): VenueIndex {
const MATCH_TERMS: { term: string; venue: string }[] = (() => {
  const fullNames = new Set(VENUES.map(v => v.name.toLowerCase()));
  const shortCounts = new Map<string, Set<string>>();
  for (const v of VENUES) {
    for (const k of shortNamesFor(v.name)) {
      if (k.length < 4) continue;
      shortCounts.set(k, (shortCounts.get(k) ?? new Set<string>()).add(v.name));
    }
  }
  const terms: { term: string; venue: string }[] = [];
  for (const v of VENUES) {
    const k = v.name.toLowerCase();
    if (GENERIC_WORDS.has(k)) continue;
    terms.push({ term: k, venue: v.name });
  }
  for (const [k, names] of shortCounts) {
    if (fullNames.has(k)) continue;
    const words = k.split(/[^a-z0-9]+/).filter(Boolean);
    if (words.length === 0 || words.every(w => GENERIC_WORDS.has(w) || REGION_WORDS.has(w))) continue;
    // A one-word short name must belong to one venue and be distinctive.
    // County words are allowed on purpose: "rutland" must reach Rutland Water
    // before the county stripping below turns it into a generic query.
    if (words.length === 1 && (names.size !== 1 || isCommonQueryWord(words[0]))) continue;
    // A longer one shared by several entries is the same water listed more
    // than once ("Nine Oaks Fishery" / "Nine Oaks Angling and Holiday
    // Centre"): take the plainest.
    const venue = [...names].sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
    terms.push({ term: k, venue });
  }
  return terms.sort((a, b) => b.term.length - a.term.length);
})();

const SORTED_VENUES = [...VENUES].sort((a, b) => b.name.length - a.name.length);

const VENUE_BY_LOWER_NAME = new Map(VENUES.map(v => [v.name.toLowerCase(), v.name]));

/** word → every venue whose name contains it as a whole word (parenthetical
 *  included: most rivers are only named there, e.g. "Lyepole (Lugg)"). */
const VENUES_BY_WORD: Map<string, string[]> = (() => {
  const idx = new Map<string, string[]>();
  for (const v of VENUES) {
    for (const w of new Set(v.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))) {
      const list = idx.get(w);
      if (list) list.push(v.name); else idx.set(w, [v.name]);
    }
  }
  return idx;
})();
return { MATCH_TERMS, SORTED_VENUES, VENUE_BY_LOWER_NAME, VENUES_BY_WORD };
}

/** Resolve ONE distinctive word to a venue.
 *   1. the river of that name ("wye" → River Wye, "frome" → River Frome (Dorset));
 *   2. the only venue with the word in its name ("coniscliffe" → High Coniscliffe);
 *   3. otherwise the word is shared by several beats of one river ("irfon",
 *      "lugg", "honddu"). Unless `unambiguousOnly`, answer with the plainest
 *      (shortest) of them — the card is headed with that beat's name, so the
 *      choice is visible. */
function venueForWord(word: string, unambiguousOnly: boolean): string | null {
  const river = idx().VENUE_BY_LOWER_NAME.get(`river ${word}`);
  if (river) return river;
  const candidates = idx().VENUES_BY_WORD.get(word) ?? [];
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  const rivers = candidates.filter(n => principalName(n).toLowerCase() === `river ${word}`);
  if (rivers.length === 1) return rivers[0];
  if (unambiguousOnly) return null;
  return [...candidates].sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
}

export function extractVenueName(text: string): string | null {
  // Pass 1: whole-word match of a full venue name or a short name
  // ("grafham water", "rutland", "river usk", "new mills").
  for (const t of idx().MATCH_TERMS) {
    if (containsWords(text, t.term)) return t.venue;
  }

  // Everything below matches on PART of a name, so it needs at least one
  // distinctive word to go on. "brown trout", "hill", "new", "day", "rising"
  // are all words in some venue's name and none of them is a venue.
  const content = contentWords(text);
  const distinctive = content.filter(isDistinctive);
  if (distinctive.length === 0) return null;

  // Pass 2: two or more leftover words appear together in a venue name
  // ("upper irfon", "arrow mill").
  if (content.length >= 2) {
    const phrase = content.join(' ');
    for (const v of idx().SORTED_VENUES) {
      if (containsWords(v.name, phrase)) return v.name;
    }
  }

  // Pass 3: a single distinctive word. The generic query is tried first: a
  // question that names a water type ("chalkstreams in Hampshire", "reservoir
  // tactics") is about the type, so one leftover word only counts as a venue
  // there if it is unambiguous.
  const generic = extractGenericQuery(text);
  const namesWaterType = generic != null && generic.waterType !== 'river' && generic.waterType !== 'loch';
  for (const word of distinctive) {
    const hit = venueForWord(word, namesWaterType);
    if (hit) return hit;
  }

  // Pass 4 (fuzzy): mistypings ("pittsford" → "Pitsford"). Edit-distance
  // budget scales with length: ≥7 chars → 2 edits, 5–6 → 1.
  let best: { name: string; dist: number } | null = null;
  for (const word of distinctive) {
    if (word.length < 5) continue;
    // A word that IS in a venue name was judged above; it is not a typo.
    if (idx().VENUES_BY_WORD.has(word)) continue;
    const maxDist = word.length >= 7 ? 2 : 1;
    for (const v of idx().SORTED_VENUES) {
      const principal = v.name.replace(/\([^)]*\)/g, '').trim();
      const firstWord = principal.split(/[\s—-]+/)[0].toLowerCase();
      if (firstWord.length < 5) continue;
      // A real word that merely contains the venue name ("beneath" ⊃ "neath")
      // is not a mishearing of it — keep the lengths close.
      if (Math.abs(firstWord.length - word.length) > 1) continue;
      const d = levenshtein(word, firstWord);
      if (d > 0 && d <= maxDist && (best == null || d < best.dist)) {
        best = { name: v.name, dist: d };
        if (d === 1) break;
      }
    }
    if (best != null && best.dist === 1) break;
  }
  return best?.name ?? null;
}

// ── Generic fallback parsing ──
export type WaterTypeKey = 'chalkstream' | 'freestone' | 'spate' | 'limestone' | 'reservoir' | 'stillwater' | 'loch' | 'river';

const WATER_TYPE_LOOKUP: { re: RegExp; key: WaterTypeKey; wt: number[] }[] = [
  // Plurals count: "chalkstreams in hampshire" used to miss the type and fall
  // through to generic RIVER advice for the county.
  { re: /\bchalk(?:\s*streams?)?\b/i, key: 'chalkstream', wt: [4] },
  { re: /\bfreestones?\b/i,          key: 'freestone',  wt: [3] },
  { re: /\bspate\b/i,                key: 'spate',      wt: [5] },
  { re: /\blimestones?\b/i,          key: 'limestone',  wt: [6] },
  { re: /\breservoir|big\s+water\b/i, key: 'reservoir', wt: [2] },
  { re: /\bstill\s*water|small\s+(?:lake|water|fishery|pond)s?\b/i, key: 'stillwater', wt: [1, 2] },
  { re: /\b(?:lochs?|loughs?|llyn)\b/i, key: 'loch',    wt: [7] },
  { re: /\brivers?\b/i,              key: 'river',      wt: [3, 4, 5, 6] },
];

export function extractCounty(text: string): string | null {
  const lower = text.toLowerCase();
  for (const p of COUNTY_PHRASES) {
    if (p.re.test(lower)) return p.county;
  }
  for (const w of COUNTY_WORDS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(lower)) {
      return w.charAt(0).toUpperCase() + w.slice(1);
    }
  }
  return null;
}

export function extractGenericQuery(text: string): { waterType: WaterTypeKey; waterTypeIds: number[]; county: string | null } | null {
  for (const lookup of WATER_TYPE_LOOKUP) {
    if (lookup.re.test(text)) {
      return { waterType: lookup.key, waterTypeIds: lookup.wt, county: extractCounty(text) };
    }
  }
  const county = extractCounty(text);
  if (county) {
    return { waterType: 'river', waterTypeIds: [3, 4, 5, 6], county };
  }
  return null;
}

/** Questions the Queries tab offers as "Try these". Each must resolve to a
 *  venue or to a water type — the ghillie answers about a water (or a type of
 *  water, optionally in a county) on a date, not open questions.
 *  `__tests__/advice_venue_query.test.ts` checks every one. */
export const EXAMPLE_QUESTIONS: readonly string[] = [
  'What flies for Grafham tomorrow?',
  'Rutland Water this Saturday',
  'What is working on the River Usk?',
  'Chalkstream in Hampshire next week',
];
