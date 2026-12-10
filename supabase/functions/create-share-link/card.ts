// Prompt 304 Task D — what a shared session card may hold. The name, venue, date and fish count
// come from the server's own rows; the rest is taken from the client, known keys only, capped.
// No Deno or network use: the tests import this file.

export const CARD_MAX_BYTES = 4096;
const TEXT_KEYS = ["species_breakdown", "top_fly_1", "top_fly_2", "method", "conditions_wind", "conditions_weather"] as const;
const TEXT_MAX = 120;

export interface ServerCardFacts { display_name: string | null; venue_name: string | null; session_date: string | null; n_fish: number }

export function buildSessionCard(server: ServerCardFacts, client: unknown): { ok: true; card: Record<string, unknown> } | { ok: false; error: string } {
  const c = client && typeof client === "object" && !Array.isArray(client) ? client as Record<string, unknown> : {};
  const card: Record<string, unknown> = {
    display_name: server.display_name ?? "",
    venue_name: server.venue_name ?? "",
    session_date: server.session_date ?? "",
    n_fish: server.n_fish,
  };
  for (const k of TEXT_KEYS) {
    const v = c[k];
    if (typeof v === "string" && v.trim()) card[k] = v.trim().slice(0, TEXT_MAX);
  }
  const t = c.conditions_temp_c;
  if (typeof t === "number" && Number.isFinite(t) && t >= -60 && t <= 60) card.conditions_temp_c = t;
  if (new TextEncoder().encode(JSON.stringify(card)).length > CARD_MAX_BYTES) return { ok: false, error: "card_snapshot too large" };
  return { ok: true, card };
}
