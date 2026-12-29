/**
 * Which catalogue and venue flies an angler is shown for a month, and in what order.
 *
 * Re-audit 2026-12-11 (docs/ADVICE_REAUDIT_2026-12-11.md rows 7 and 10): the catalogue list was
 * sorted by name ("Agile Darter Nymph, Apache Lure, App's Bloodworm...") and the venue's own list
 * ignored the month's grade and the fishery's bans (Mayfly and Daddy leading the Test in April,
 * Booby listed at a water that bans boobies).
 *
 * The order and the ban classes come from master's fly_month_rank (Database/etl/build_fly_month_rank.py):
 * plan flies first, then main before secondary, then evidence. A fly absent from a cell is not
 * graded at least 'secondary' that month.
 *
 * No imports: written for the phone and for get-venue-advice to copy unchanged as
 * supabase/functions/_shared/fly_lists.ts (Lovable 311). Tests: __tests__/flyLists.test.ts.
 */

/** One fly_month_rank row as both apps read it (ban_classes is JSON text on Supabase). */
export interface RankRow {
  pattern_name: string;
  rank: number;
  ban_classes?: string[] | string | null;
}

/** A venue-list fly: only the name matters here; every other field is carried through. */
export interface NamedFly { n: string }

const norm = (s: string): string => s.toLowerCase().replace(/['’]/g, '').replace(/\s+/g, ' ').trim();

export function banClassesOf(row: RankRow): string[] {
  const b = row.ban_classes;
  if (!b) return [];
  if (Array.isArray(b)) return b;
  try {
    const v = JSON.parse(b);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** The fishery's bans as the engine reads them: a full booby ban also covers boobies on a sinker. */
function banSet(bans: string[] | null | undefined): Set<string> {
  const s = new Set(bans ?? []);
  if (s.has('buoyant_lure')) s.add('buoyant_on_sinker');
  return s;
}

// Third audit row 13 (Nick, 2026-12-11): a snake is a single-hook fly with its own ban class,
// not a tandem; a FAB is not a booby. Kept byte-identical with the hub's _shared/fly_lists.ts.
const NAME_BANS: Array<[string, RegExp]> = [
  ['buoyant_lure', /boob|popper/i],
  ['tandem_lure', /tandem|double[- ]hook/i],
  ['snakes', /\bsnakes?\b/i],
];

/** normalised name or alias -> catalogue name, from the catalogue's flies (name + aliases). */
export function catalogueIndex(flies: Array<{ name: string; aliases?: string[] | null }>): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of flies) {
    for (const a of f.aliases ?? []) if (!m.has(norm(a))) m.set(norm(a), f.name);
  }
  for (const f of flies) m.set(norm(f.name), f.name);      // a name beats another fly's alias
  return m;
}

function banned(classes: string[], bans: Set<string>): boolean {
  return classes.some((c) => bans.has(c));
}

/**
 * The catalogue list for a water type and month: rank order, banned flies struck out.
 * `bans` null means the rules are unknown: nothing is struck.
 */
export function rankedCatalogueFlies(rows: RankRow[], bans: string[] | null | undefined, maxOut = 10): string[] {
  const b = banSet(bans);
  return [...rows]
    .sort((p, q) => p.rank - q.rank)
    .filter((r) => !banned(banClassesOf(r), b))
    .slice(0, maxOut)
    .map((r) => r.pattern_name);
}

/**
 * The venue's own fly list for a month, already in the venue's order:
 *  - a fly the catalogue knows (`catalogue`: normalised name or alias -> catalogue name, see
 *    catalogueIndex) is kept only if its catalogue name is in this month's rank rows (main or secondary);
 *  - a fly whose ban class the fishery bans goes (classes from its rank row, or its name);
 *  - a name the catalogue does not know is kept: there is nothing to judge it by;
 *  - spelling variants of one fly ("Damsel Nymphs", "Damsel Nymph") are shown once.
 */
export function filterVenueFlies<T extends NamedFly>(
  flies: T[], rows: RankRow[], catalogue: Map<string, string>, bans: string[] | null | undefined, maxOut = 12,
): T[] {
  const b = banSet(bans);
  const inMonth = new Map(rows.map((r) => [norm(r.pattern_name), banClassesOf(r)]));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const f of flies) {
    const k = norm(f.n);
    const canon = catalogue.get(k) ?? catalogue.get(k.replace(/s$/, ''));
    const key = norm(canon ?? k).replace(/s$/, '');
    if (seen.has(key)) continue;
    const classes = canon !== undefined ? inMonth.get(norm(canon)) : (inMonth.get(k) ?? inMonth.get(key));
    if (classes === undefined && canon !== undefined) continue;
    const byName = NAME_BANS.filter(([, rx]) => rx.test(f.n)).map(([c]) => c);
    if (banned([...(classes ?? []), ...byName], b)) continue;
    seen.add(key);
    out.push(f);
    if (out.length >= maxOut) break;
  }
  return out;
}
