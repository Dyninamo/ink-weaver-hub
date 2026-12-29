export function linkExpiry(keep: boolean, now = Date.now()): string | null {
  return keep ? null : new Date(now + 30 * 86400000).toISOString();
}
