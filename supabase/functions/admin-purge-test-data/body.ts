// Prompt 273 — the request body of admin-purge-test-data. No Deno or network use, so the
// project's tests import this file directly.
export const AGENTS = ["claude", "lovable", "sindri"] as const;
export type Agent = (typeof AGENTS)[number];
export type PurgeBody = { ok: true; agent: Agent; dry_run: boolean } | { ok: false; error: string };

/** Only `agent` and `dry_run` are accepted: ids never come from the request. dry_run defaults to true. */
export function parsePurgeBody(body: unknown): PurgeBody {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).filter((k) => k !== "agent" && k !== "dry_run");
  if (extra.length > 0) return { ok: false, error: `unknown field(s): ${extra.join(", ")}` };
  if (typeof b.agent !== "string" || !(AGENTS as readonly string[]).includes(b.agent)) {
    return { ok: false, error: `agent must be one of: ${AGENTS.join(", ")}` };
  }
  const dry = b.dry_run;
  if (dry !== undefined && typeof dry !== "boolean") {
    return { ok: false, error: "dry_run must be true or false" };
  }
  return { ok: true, agent: b.agent as Agent, dry_run: typeof dry === "boolean" ? dry : true };
}

/** PostgREST `in.(...)` list with every value quoted. */
export function inList(values: string[]): string {
  return `(${values.map((v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`;
}

/** An `or=` filter over the given columns; null when no column has any value (nothing may match). */
export function orFilter(parts: Array<[column: string, values: string[]]>): string | null {
  const used = parts.filter(([, v]) => v.length > 0).map(([c, v]) => `${c}.in.${inList(v)}`);
  return used.length > 0 ? used.join(",") : null;
}
