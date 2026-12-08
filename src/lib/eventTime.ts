// 274: a passport catch has a time only when the return recorded one, so event_time can be NULL.
// NULL means "not recorded": it sorts after the timed events (then by sort_order) and shows no time.

type Timed = { event_time?: string | null; sort_order?: number | null };

/** Epoch ms of the event's time, or null when it has none. */
export function eventTimeMs(e: Timed): number | null {
  if (e?.event_time == null) return null;
  const ms = Date.parse(e.event_time);
  return Number.isNaN(ms) ? null : ms;
}

/** ORDER BY event_time NULLS LAST, sort_order. */
export function compareEventTime(a: Timed, b: Timed): number {
  const ta = eventTimeMs(a);
  const tb = eventTimeMs(b);
  if (ta !== null && tb !== null && ta !== tb) return ta - tb;
  if (ta === null && tb !== null) return 1;
  if (ta !== null && tb === null) return -1;
  return (a.sort_order ?? 0) - (b.sort_order ?? 0);
}

/** "HH:MM" for a recorded time; an empty string when there is none. */
export function formatEventTime(iso: string | null | undefined): string {
  const ms = eventTimeMs({ event_time: iso });
  if (ms === null) return "";
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
