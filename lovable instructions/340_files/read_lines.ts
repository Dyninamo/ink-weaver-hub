/**
 * The read of the day and the rule card, from the day state (Fable review DESIGN.md 2.5; Lovable 340).
 *
 * Port of scripts/advise/read_lines.py, the reference. One file, used unchanged by the phone and by
 * get-venue-advice (_shared/read_lines.ts); config/read_lines_cases.json pins them together. It has
 * no imports, so it runs in Deno and in Hermes unchanged. Change the Python first, regenerate the cases,
 * then copy this file.
 *
 * The read is one sourced line per topic (river, rain, wind, light, air), chosen by the day's band and
 * worded per family of water; a cell the research does not support is not shown. The rule card is
 * chosen by class, at most one rule per condition, never by the size of its effect.
 */

export type ReadDoc = any;

export interface ReadLine {
  topic: string;
  band: string;
  text: string;
}

function bandOf(state: any, topic: string): string | null {
  if (topic === 'river') return state?.river?.phase ?? null;
  return state?.[topic]?.band ?? null;
}

function fill(text: string, state: any): string {
  const w = state?.wind ?? {};
  const mph = w.mean_mph != null ? String(w.mean_mph) : 'unknown';
  const gust = w.gust_mph != null ? String(w.gust_mph) : 'unknown';
  return text.split('{mph}').join(mph).split('{gust_mph}').join(gust);
}

export function composeRead(state: any, doc: ReadDoc, boat = false): ReadLine[] {
  const fam = (doc.families ?? {})[state?.family ?? ''] ?? {};
  const out: ReadLine[] = [];
  for (const topic of doc.order[state?.kind === 'river' ? 'river' : 'stillwater'] as string[]) {
    const band = bandOf(state, topic);
    const cell = band ? (fam[topic] ?? {})[band] : null;
    if (!cell) continue;
    // a line that names a second condition ("mild and overcast") shows only when that holds too
    const also = (cell.also ?? {}) as Record<string, string[]>;
    if (Object.keys(also).some((t) => !also[t].includes(bandOf(state, t) as string))) continue;
    const text = boat && cell.boat_text ? cell.boat_text : cell.text;
    out.push({ topic, band: band as string, text: fill(text, state) });
  }
  return out;
}

export function selectRules<T extends { condition_type?: string | null; condition_value?: string | null }>(
  rules: T[], ruleBands: Record<string, string | null> | null | undefined, doc: ReadDoc, cap = 4): T[] {
  if (!ruleBands) return [];
  const order = doc.rule_order as string[];
  const best: Record<string, T> = {};
  for (const r of rules) {
    const ct = r.condition_type ?? '';
    const want = ruleBands[ct];
    if (order.includes(ct) && want != null && !(ct in best)
        && String(want).toLowerCase() === String(r.condition_value ?? '').toLowerCase()) best[ct] = r;
  }
  return order.filter((ct) => ct in best).map((ct) => best[ct]).slice(0, cap);
}
