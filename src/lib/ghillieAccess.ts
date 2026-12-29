/** 324: phone-compatible, bounded device preferences for one water and day. */
export type GhillieAccess = "boat" | "bank";
export const GHILLIE_ACCESS_KEY = "ghillie_access_v1";
type Entry = { k: string; a: GhillieAccess };
function read(): Entry[] {
  try {
    const value = JSON.parse(localStorage.getItem(GHILLIE_ACCESS_KEY) ?? "[]");
    if (!Array.isArray(value) || value.some((e) => !e || typeof e.k !== "string" || (e.a !== "boat" && e.a !== "bank"))) return [];
    return value.slice(-30);
  } catch { return []; }
}
export function getAccess(venueId: string | null | undefined, date: string): GhillieAccess | null {
  if (!venueId) return null;
  const key = `${venueId}|${date}`;
  return read().reverse().find((e) => e.k === key)?.a ?? null;
}
export function setAccess(venueId: string, date: string, access: GhillieAccess): void {
  if (!venueId || (access !== "boat" && access !== "bank")) return;
  const key = `${venueId}|${date}`;
  try { localStorage.setItem(GHILLIE_ACCESS_KEY, JSON.stringify([...read().filter((e) => e.k !== key), { k: key, a: access }].slice(-30))); } catch { /* private mode / quota */ }
}
export function clearGhillieAccess(): void {
  try { localStorage.removeItem(GHILLIE_ACCESS_KEY); } catch { /* private mode */ }
}
