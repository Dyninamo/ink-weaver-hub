/**
 * Flies for the day: the month's list dressed for today's conditions (Fable review DESIGN.md 2.4; Lovable 341).
 *
 * Port of scripts/advise/fly_dress.py, the reference. One file, used unchanged by the phone and by
 * get-venue-advice (_shared/fly_dress.ts); config/fly_dress_cases.json pins them together. No imports,
 * so it runs in Deno and in Hermes unchanged. Change the Python first, regenerate the cases, then copy.
 *
 * The month still chooses the flies. The day chooses which end of each fly's hook range, which of its
 * weights, and moves kinds of fly up or down by a bounded amount. Colour is not touched. Where two
 * rules pull opposite ways, the river wins, then water temperature, wind, light, air.
 */

export type FlyRulesDoc = any;

export interface DressFly {
  name: string;
  category?: string | null;
  sub_category?: string | null;
  hook_size_min?: number | null;
  hook_size_max?: number | null;
  weights?: string[] | null;
}

export interface DressedFly {
  name: string;
  size: string | null;
  weight: string | null;
  moved: number;
}

const TOPIC_ORDER = ['river', 'water_temp', 'wind', 'light', 'air', 'rain', 'flags'];
const MAX_MOVE = 2;

function dayValue(state: any, key: string): any {
  if (key === 'river') return state?.river?.phase ?? null;
  if (key === 'water_temp') return state?.water_temp?.band ?? null;
  if (key === 'flags') return [...(state?.air?.flags ?? []), ...(state?.rain?.flags ?? [])];
  return state?.[key]?.band ?? null;
}

function matches(when: Record<string, string[]>, state: any): boolean {
  for (const k of Object.keys(when)) {
    const got = dayValue(state, k);
    if (k === 'flags') {
      if (!(got as string[]).some((f) => when[k].includes(f))) return false;
    } else if (!when[k].includes(got)) return false;
  }
  return true;
}

function ruleRank(r: any): number {
  const keys = Object.keys(r.when ?? {});
  return keys.length ? Math.min(...keys.map((k) => TOPIC_ORDER.indexOf(k))) : TOPIC_ORDER.length;
}

export function matchedRules(state: any, doc: FlyRulesDoc): any[] {
  const fam = state?.family;
  const hits = (doc.rules as any[]).map((r, i) => ({ r, i }))
    .filter(({ r }) => r.families.includes(fam) && matches(r.when, state));
  hits.sort((a, b) => ruleRank(a.r) - ruleRank(b.r) || a.i - b.i);   // stable: file order within a topic
  return hits.map(({ r }) => r);
}

export function sizeHint(lo: number | null | undefined, hi: number | null | undefined, way: string | null): string | null {
  if (lo == null || hi == null || way == null) return null;
  const a = Math.min(lo, hi), b = Math.max(lo, hi);   // the smaller number is the bigger hook
  const sizes: number[] = [];
  for (let s = a + (a % 2); s <= b; s += 2) sizes.push(s);
  if (!sizes.length) sizes.push(a);
  const k = Math.max(1, Math.ceil(sizes.length / 3));
  const pick = way === 'larger' ? sizes.slice(0, k) : sizes.slice(sizes.length - k);
  return pick.length === 1 ? String(pick[0]) : `${pick[0]}-${pick[pick.length - 1]}`;
}

export function weightHint(weights: string[] | null | undefined, way: string | null, order: Record<string, number>): string | null {
  const w = (weights ?? []).filter((x) => x in order);
  if (way == null || w.length < 2) return null;
  let best = w[0];
  for (const x of w) {
    if (way === 'heavier' ? order[x] > order[best] : order[x] < order[best]) best = x;
  }
  return best;
}

export function dressFlies(flies: DressFly[], state: any, doc: FlyRulesDoc): { flies: DressedFly[]; changes: string[] } {
  const hits = matchedRules(state, doc);
  const sizeWay = hits.find((r) => r.effects.size)?.effects.size ?? null;
  const weightWay = hits.find((r) => r.effects.weight)?.effects.weight ?? null;
  const up0 = new Set<string>(hits.flatMap((r) => r.effects.up ?? []));
  const down0 = new Set<string>(hits.flatMap((r) => r.effects.down ?? []));
  const up = new Set([...up0].filter((k) => !down0.has(k)));
  const down = new Set([...down0].filter((k) => !up0.has(k)));
  const rows = flies.map((f, i) => {
    const kinds = [f.category, f.sub_category].filter((k): k is string => k != null);
    const shift = (kinds.some((k) => up.has(k)) ? 1 : 0) - (kinds.some((k) => down.has(k)) ? 1 : 0);
    return { key: i - shift * (MAX_MOVE + 0.5), i, f };
  });
  rows.sort((a, b) => a.key - b.key || a.i - b.i);
  const out = rows.map(({ i, f }, newI) => ({
    name: f.name,
    size: sizeHint(f.hook_size_min, f.hook_size_max, sizeWay),
    weight: weightHint(f.weights, weightWay, doc.weight_order),
    moved: i - newI,
  }));
  const changes: string[] = [];
  for (const r of hits) if (!changes.includes(r.reason)) changes.push(r.reason);
  return { flies: out, changes: changes.slice(0, 3) };
}
