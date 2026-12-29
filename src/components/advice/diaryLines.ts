import type { VenueAdviceResponse } from "@/services/adviceService";
type Detail = NonNullable<VenueAdviceResponse["diary_detail"]>;
const hh = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, "0")}:00`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const rec = (v?: string | null) => (v && v !== "not_recorded" ? v : undefined);
export function diaryLines(dd: Detail | null, month: string): { summary: string; thin?: string; flies?: string; methods: string[]; bestHours?: string } {
  const nCatches = dd?.n_catches ?? 0, nSessions = dd?.n_sessions ?? 0, nYear = dd?.points?.length ?? 0;
  if (!dd || (nCatches === 0 && nYear === 0)) return { summary: "Not enough diaries here yet: no angler has shared a catch at this water.", methods: [] };
  const methods = (dd.depth_retrieve ?? [])
    .map((r) => ({ n: r.n_catches, parts: [rec(r.depth_zone), rec(r.retrieve)?.toLowerCase(), rec(r.line_type) ? `${r.line_type} line` : undefined].filter(Boolean) as string[] }))
    .filter((m) => m.n > 0 && m.parts.length > 0).slice(0, 3)
    .map((m) => { const t = m.parts.join(", "); return `${t.charAt(0).toUpperCase()}${t.slice(1)}: ${m.n} fish`; });
  const flies = (dd.month_flies ?? []).filter((f) => f.fly).slice(0, 6);
  const nTimed = (dd.catch_times ?? []).reduce((s, t) => s + (t.n_catches ?? 0), 0);
  const bh = dd.best_hours;
  return {
    summary: nCatches > 0
      ? `${nCatches} fish from ${plural(nSessions, "session")} logged here in ${month}.`
      : `No catches logged here in ${month} yet; ${nYear} across the year.`,
    thin: nCatches > 0 && nSessions < 3 ? `Only ${plural(nSessions, "session")} so far: take these as a hint, not a pattern.` : undefined,
    flies: flies.length ? flies.map((f) => (f.n > 0 ? `${f.fly} (${f.n})` : f.fly)).join(", ") : undefined,
    methods,
    bestHours: bh ? `${hh(bh.from)} to ${hh(bh.to + 1)}: ${bh.n_catches} of ${nTimed} timed fish this month.`
      : nCatches > 0 ? "Not enough timed catches this month to pick out the best hours." : undefined,
  };
}
