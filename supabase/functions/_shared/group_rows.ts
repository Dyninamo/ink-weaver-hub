/**
 * Prompt 249 — a bulk upsert writes NULL for a key that one row lacks and
 * another has. Group rows by their exact key set and upsert each group
 * separately so a key the client did not send is never written.
 */
export function groupBySameKeys<T extends Record<string, unknown>>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const sig = Object.keys(row).sort().join(",");
    const g = groups.get(sig);
    if (g) g.push(row); else groups.set(sig, [row]);
  }
  return [...groups.values()];
}

/** Split a list into chunks so `.in()` filters stay within URL limits. */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
