// Prompt 296 — what master may set on a venue request. Pure, so the tests run the deployed code.
export const MAX_ROWS = 500;
export const UPDATE_FIELDS = [
  "status", "venue_id", "provisional_venue_id", "demand_users", "demand_sessions",
  "decision_applied_at", "processed_at", "pulled_at", "notes",
];
// A master-originated row may carry anything but a user (and an angler's own note).
export const INSERT_FIELDS = [
  "request_id", "source", "queried_name", "extracted_name", "water_type", "water_type_id", "county",
  "full_query", "latitude", "longitude", "website_url", "facebook_url", "created_at",
  ...UPDATE_FIELDS,
];
const STATUSES = ["pending", "provisional", "aliased", "merged", "rejected", "approved", "snoozed"];
const TIMES = ["decision_applied_at", "processed_at", "pulled_at", "created_at"];
const COUNTS = ["demand_users", "demand_sessions"];
const NUMBERS = ["latitude", "longitude"];

type Row = Record<string, unknown>;
type Parsed = { ok: true; rows: Row[]; insert: Row[] } | { ok: false; error: string };

function checkValues(row: Row, where: string): string | null {
  for (const [k, v] of Object.entries(row)) {
    if (k === "request_id") continue;
    if (v === null) { if (k === "status" || COUNTS.includes(k)) return `${where}: ${k} cannot be null`; continue; }
    if (k === "status") { if (!STATUSES.includes(v as string)) return `${where}: status must be one of ${STATUSES.join(", ")}`; }
    else if (COUNTS.includes(k)) { if (!Number.isInteger(v) || (v as number) < 0) return `${where}: ${k} must be a whole number, 0 or more`; }
    else if (k === "water_type_id") { if (!Number.isInteger(v)) return `${where}: ${k} must be a whole number`; }
    else if (NUMBERS.includes(k)) { if (typeof v !== "number" || !Number.isFinite(v)) return `${where}: ${k} must be a number`; }
    else if (TIMES.includes(k)) { if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return `${where}: ${k} must be a timestamp`; }
    else if (typeof v !== "string") return `${where}: ${k} must be text`;
  }
  return null;
}

function checkList(raw: unknown, name: string, allowed: string[]): { rows: Row[] } | { error: string } {
  if (raw === undefined) return { rows: [] };
  if (!Array.isArray(raw)) return { error: `${name} must be a list` };
  if (raw.length > MAX_ROWS) return { error: `${name}: at most ${MAX_ROWS} per call` };
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    const where = `${name}[${i}]`;
    if (!row || typeof row !== "object" || Array.isArray(row)) return { error: `${where} must be an object` };
    const id = (row as Row).request_id;
    if (typeof id !== "string" || id.length < 4 || id.length > 80) return { error: `${where}: request_id must be 4 to 80 characters` };
    if (seen.has(id)) return { error: `${where}: request_id ${id} is repeated` };
    seen.add(id);
    const bad = Object.keys(row as Row).filter((k) => k !== "request_id" && !allowed.includes(k));
    if (bad.length > 0) return { error: `${where}: field(s) not allowed: ${bad.join(", ")}` };
    const valueError = checkValues(row as Row, where);
    if (valueError) return { error: valueError };
  }
  return { rows: raw as Row[] };
}

export function parseUpdateBody(raw: unknown): Parsed {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "body must be a JSON object" };
  const b = raw as Row;
  const extra = Object.keys(b).filter((k) => k !== "rows" && k !== "insert");
  if (extra.length > 0) return { ok: false, error: `unknown field(s): ${extra.join(", ")}` };
  const rows = checkList(b.rows, "rows", UPDATE_FIELDS);
  if ("error" in rows) return { ok: false, error: rows.error };
  const insert = checkList(b.insert, "insert", INSERT_FIELDS);
  if ("error" in insert) return { ok: false, error: insert.error };
  for (let i = 0; i < insert.rows.length; i++) {
    const r = insert.rows[i];
    if (r.source !== "master" && r.source !== "passport") return { ok: false, error: `insert[${i}]: source must be master or passport` };
    if (typeof r.queried_name !== "string" || r.queried_name.length < 1 || r.queried_name.length > 200) {
      return { ok: false, error: `insert[${i}]: queried_name must be 1 to 200 characters` };
    }
  }
  if (rows.rows.length === 0 && insert.rows.length === 0) return { ok: false, error: "send rows or insert" };
  return { ok: true, rows: rows.rows, insert: insert.rows };
}

// Prompt 297 — the two venue actions. A body with `action` is one of these; `dry_run` is true unless
// the caller sends exactly false.
export const REJECT_REASONS = ["not_a_fishery", "do_not_list", "out_of_scope"];
export type VenueAction =
  | { ok: true; action: "reject_venue"; venue_id: string; reason: string; dry_run: boolean }
  | { ok: true; action: "undo_reject_venue"; log_id: number; dry_run: boolean }
  | { ok: false; error: string };

export function isActionBody(raw: unknown): boolean {
  return !!raw && typeof raw === "object" && !Array.isArray(raw) && "action" in (raw as Row);
}

export function parseActionBody(raw: unknown): VenueAction {
  const b = raw as Row;
  if (b.dry_run !== undefined && typeof b.dry_run !== "boolean") return { ok: false, error: "dry_run must be true or false" };
  const dry_run = b.dry_run !== false;
  const only = (allowed: string[]) => Object.keys(b).filter((k) => !allowed.includes(k));
  if (b.action === "reject_venue") {
    const extra = only(["action", "venue_id", "reason", "dry_run"]);
    if (extra.length > 0) return { ok: false, error: `unknown field(s): ${extra.join(", ")}` };
    if (typeof b.venue_id !== "string" || b.venue_id.length < 1 || b.venue_id.length > 80) return { ok: false, error: "venue_id is required" };
    if (typeof b.reason !== "string" || !REJECT_REASONS.includes(b.reason)) return { ok: false, error: `reason must be one of ${REJECT_REASONS.join(", ")}` };
    return { ok: true, action: "reject_venue", venue_id: b.venue_id, reason: b.reason, dry_run };
  }
  if (b.action === "undo_reject_venue") {
    const extra = only(["action", "log_id", "dry_run"]);
    if (extra.length > 0) return { ok: false, error: `unknown field(s): ${extra.join(", ")}` };
    if (!Number.isSafeInteger(b.log_id) || (b.log_id as number) < 1) return { ok: false, error: "log_id must be a whole number" };
    return { ok: true, action: "undo_reject_venue", log_id: b.log_id as number, dry_run };
  }
  return { ok: false, error: "action must be reject_venue or undo_reject_venue" };
}
