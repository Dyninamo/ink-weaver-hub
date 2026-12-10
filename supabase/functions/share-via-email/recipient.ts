// 306 S7 — the recipient of a share email. No Deno or network use: the tests import this file.
const ADDRESS_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A plain address, trimmed and lower-cased, or null. At most 254 characters. */
export function cleanRecipient(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 254) return null;
  const v = value.trim().toLowerCase();
  if (v.length === 0 || v.length > 254) return null;
  return ADDRESS_RE.test(v) ? v : null;
}

export const RECIPIENT_DAILY_LIMIT = 3;
export const GLOBAL_DAILY_DEFAULT = 100;

/** SHARE_EMAIL_GLOBAL_DAILY as a positive whole number, else the default. */
export function globalDailyLimit(raw: string | undefined | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : GLOBAL_DAILY_DEFAULT;
}
