// Prompt 291 — extra rules for admin-upsert on public.test_fixtures. No Deno or network use,
// so the project's tests import this file directly.
// Master may mark and unmark test VENUES only; a test login is added by a prompt, never a script.
export const FIXTURES_TABLE = "test_fixtures";
export const FIXTURES_CONFLICT = "kind,id";

export type GuardResult = { ok: true } | { ok: false; error: string };

/** Every upserted row must be a `kind = 'venue'` row with a text id. */
export function checkFixtureRows(rows: unknown): GuardResult {
  if (!Array.isArray(rows)) return { ok: false, error: "rows must be an array" };
  for (const r of rows) {
    if (!r || typeof r !== "object" || Array.isArray(r)) {
      return { ok: false, error: "test_fixtures: every row must be an object" };
    }
    const row = r as Record<string, unknown>;
    if (row.kind !== "venue") {
      return { ok: false, error: "test_fixtures: only rows with kind 'venue' may be written" };
    }
    if (typeof row.id !== "string" || row.id.trim() === "") {
      return { ok: false, error: "test_fixtures: id must be a non-empty string" };
    }
  }
  return { ok: true };
}

/** delete_ids for this table are text venue ids. */
export function checkFixtureDeleteIds(ids: unknown): GuardResult {
  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: false, error: "delete_ids must be a non-empty array" };
  }
  if (!ids.every((v) => typeof v === "string" && v.trim() !== "")) {
    return { ok: false, error: "test_fixtures: delete_ids must be non-empty strings" };
  }
  return { ok: true };
}

/** Given every stored fixture row whose id is in delete_ids: refuse if any is not a venue. */
export function checkFixtureDeleteTargets(found: Array<{ kind: string; id: string }>): GuardResult {
  const bad = found.filter((r) => r.kind !== "venue").map((r) => r.id);
  if (bad.length > 0) {
    return { ok: false, error: `test_fixtures: only kind 'venue' rows may be deleted (refused: ${bad.join(", ")})` };
  }
  return { ok: true };
}
