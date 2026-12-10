// 306 S9 — read a JSON request body; anything that is not a JSON object is a 400, not a 500.
// No Deno use: the tests import this file.
export class BadBodyError extends Error {
  constructor() { super("body must be JSON"); this.name = "BadBodyError"; }
}

// deno-lint-ignore no-explicit-any
export async function readJsonBody(req: Request): Promise<any> {
  let body: unknown;
  try { body = await req.json(); } catch { throw new BadBodyError(); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadBodyError();
  return body;
}

/** For the outer catch: a 400 for a bad body, else null. */
export function badBodyResponse(err: unknown, headers: Record<string, string>): Response | null {
  if (!(err instanceof BadBodyError)) return null;
  return new Response(JSON.stringify({ error: "body must be JSON" }), {
    status: 400, headers: { ...headers, "Content-Type": "application/json" },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}
