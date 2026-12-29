export type GaugeBand = "low" | "normal" | "up" | "high" | "spate";
export interface GaugeBandsRow { parameter: string; p25: number | null; p75: number | null; p90: number | null; p97: number | null }
export const GAUGE_BAND_TEXT: Record<GaugeBand, string> =
  { low: "Low", normal: "Normal height", up: "Up a little", high: "High", spate: "In spate" };
/** Missing row, parameter reading or percentile means use the rain band. Chalk streams do not spate. */
export function gaugeBand(row: GaugeBandsRow | null | undefined, levelLatest: number | null | undefined,
                          flowLatest: number | null | undefined, chalk: boolean): GaugeBand | null {
  const v = row?.parameter === "flow_m3s" ? flowLatest : row?.parameter === "level_m" ? levelLatest : null;
  if (!row || v == null || row.p25 == null || row.p75 == null || row.p90 == null || row.p97 == null) return null;
  const b: GaugeBand = v <= row.p25 ? "low" : v <= row.p75 ? "normal" : v <= row.p90 ? "up" : v <= row.p97 ? "high" : "spate";
  return chalk && b === "spate" ? "high" : b;
}
/** Up uses normal advice; spate uses high advice. */
export const adviceBandOf = (g: GaugeBand): "low" | "normal" | "high" =>
  g === "low" ? "low" : g === "high" || g === "spate" ? "high" : "normal";
