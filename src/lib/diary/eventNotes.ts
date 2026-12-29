/** A session event's notes: plain words, or the phone's JSON ({text, kept_released, ...}),
 *  possibly with words typed after it on the web. Same rule as the phone's notesText. */
export interface EventNotes { text: string | null; extras: Record<string, unknown> | null }
export function readEventNotes(raw: string | null | undefined): EventNotes {
  const s = (raw ?? "").trim();
  if (!s) return { text: null, extras: null };
  if (!s.startsWith("{")) return { text: s, extras: null };
  const end = s.lastIndexOf("}");
  try {
    const o = JSON.parse(s.slice(0, end + 1));
    if (!o || typeof o !== "object" || Array.isArray(o)) return { text: s, extras: null };
    const { text, ...extras } = o as Record<string, unknown>;
    const parts = [typeof text === "string" ? text.trim() : "", s.slice(end + 1).trim()].filter(Boolean);
    return { text: parts.length ? parts.join("\n") : null, extras };
  } catch {
    return { text: s, extras: null };
  }
}
export function keptFromNotes(raw: string | null | undefined): "kept" | "released" | null {
  const k = readEventNotes(raw).extras?.kept_released;
  return k === "kept" || k === "released" ? k : null;
}
/** Write the angler's words back, keeping every other key the phone put there. */
export function writeEventNotes(extras: Record<string, unknown> | null, text: string | null, kept?: string | null): string | null {
  const words = text?.trim() || null;
  if (!extras) return words;
  const o: Record<string, unknown> = { ...extras };
  if (kept === "kept" || kept === "released") o.kept_released = kept;
  if (words) o.text = words;
  return JSON.stringify(o);
}
