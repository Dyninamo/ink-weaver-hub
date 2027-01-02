// Prompt 345: MET's answer starts at the present hour, so replacing the stored one threw away the morning: on 302 of
// 307 wet days "today" was no longer a wet day by noon (review 2027-01-01, 06-3). Today's gone hours are kept here
// (nothing reads an earlier day, and the stored answer must not grow).
// Imports only metno.ts, so the tests can load it.
import { londonDate } from "./metno.ts";

// deno-lint-ignore no-explicit-any
type Raw = any;

/** The new answer with the stored answer's earlier hours of today in front. */
export function keepPastHours(stored: Raw, fresh: Raw, nowMs: number): Raw {
  const old = stored?.properties?.timeseries, next = fresh?.properties?.timeseries;
  if (!Array.isArray(old) || !Array.isArray(next) || !next.length) return fresh;
  const from = londonDate(new Date(nowMs).toISOString());
  const first = Date.parse(next[0].time);
  // Only steps that stand for one hour: a six-hour step would overlap the hours after it.
  const past = old.filter((s: Raw) => Date.parse(s?.time) < first && s?.data?.next_1_hours && londonDate(s.time) >= from);
  return past.length ? { ...fresh, properties: { ...fresh.properties, timeseries: [...past, ...next] } } : fresh;
}
