// Which months a weather rule applies in (wt_condition_advice.months): master's file, copied
// unchanged. Port of Database/rule_months.py and the phone's src/lib/tips/ruleMonths.ts, all three
// pinned by _shared/rule_month_cases.json. Stored text "4,5,6" ascending; '' or null = all year.
// Rules for one (water type, condition, value) are either one all-year row or month rows covering
// 1..12 exactly once, so filtering by month leaves exactly one row per condition value.

export function parseMonths(months: string | number[] | null | undefined): number[] | null {
  if (months == null) return null;
  const vals = typeof months === "string"
    ? (months.trim() ? months.split(",").map((p) => Number(p)) : [])
    : months.map(Number);
  return vals.length ? vals : null;
}

export function appliesInMonth(months: string | number[] | null | undefined, month: number): boolean {
  const m = parseMonths(months);
  return m == null || m.includes(month);
}
