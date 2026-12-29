import { supabase } from "@/integrations/supabase/client";
import { fromRemote, REMOTE_SESSION_COLUMNS, REMOTE_EVENT_COLUMNS, type RemoteSessionRow, type RemoteEventRow } from "./diaryModel";
import { catchesCsv, sessionsCsv } from "./diaryExport";

/** Advance by rows received, not the requested size: honours lower service caps. */
export async function readAllPages(table: string, makeQuery: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error, count } = await makeQuery().range(rows.length, rows.length + 999);
    if (error) throw new Error(`Export failed: ${table}`);
    rows.push(...(data ?? []));
    if (!data?.length || (count != null && rows.length >= count)) return rows;
  }
}
const own = (table: string, column: string, id: string, columns = "*", key = "id") =>
  readAllPages(table, () => (supabase.from as any)(table).select(columns, { count: "exact" }).eq(column, id).order(key));
async function children(table: string, ids: string[], columns = "*") {
  const out: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    out.push(...await readAllPages(table, () => (supabase.from as any)(table).select(columns, { count: "exact" }).in("session_id", ids.slice(i, i + 200)).order("id")));
  }
  return out;
}
export async function buildAccountExport(userId: string, kind: "catches" | "sessions" | "full") {
  const sessions = await own("fishing_sessions", "user_id", userId, kind === "full" ? "*" : REMOTE_SESSION_COLUMNS);
  const ids = sessions.map(s => s.id);
  const events = await children("session_events", ids, kind === "full" ? "*" : REMOTE_EVENT_COLUMNS);
  if (kind !== "full") {
    const diary = sessions.map(s => fromRemote(s as RemoteSessionRow, events.filter(e => e.session_id === s.id) as RemoteEventRow[]));
    return { text: kind === "catches" ? catchesCsv(diary) : sessionsCsv(diary), type: "text/csv;charset=utf-8", n: sessions.length };
  }
  const profile = (await own("user_profiles", "id", userId))[0] ?? null;
  const preferences = (await own("user_preferences", "user_id", userId, "*", "user_id"))[0] ?? null;
  const legal_acceptances = await own("legal_acceptances", "user_id", userId);
  const rods = await children("session_rods", ids);
  const trail = await children("session_trails", ids);
  const rigs = await own("angler_rigs", "user_id", userId);
  const lines = await own("angler_lines", "user_id", userId);
  const rod_setups = await own("user_rod_setups", "user_id", userId);
  const presets = await own("user_presets", "user_id", userId);
  const questions = await own("user_queries", "user_id", userId, "*", "query_id");
  const notable_fish = profile?.profile_id ? await own("notable_fish", "profile_id", profile.profile_id, "*", "fish_id") : [];
  const full = { exported_at: new Date().toISOString(), format: "itscatching-full-1", profile, preferences, legal_acceptances,
    sessions: sessions.map(s => ({ ...s, events: events.filter(e => e.session_id === s.id), rods: rods.filter(r => r.session_id === s.id), trail: trail.filter(t => t.session_id === s.id) })),
    tackle: { rigs, lines, rod_setups, presets }, questions, notable_fish };
  return { text: JSON.stringify(full, null, 2), type: "application/json", n: sessions.length };
}
export function downloadExport(text: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
