import { plainLine } from "../_shared/html.ts";
export interface IncidentReport {
  id: string; created_at?: string; kind: string; note: string | null;
  latitude: number | null; longitude: number | null; accuracy_m: number | null;
  venue_id: string | null; photo_count: number;
  forwarded_to?: string[] | null; forwarded_at?: string | null;
  forward_payload?: { from: string; to: string; subject: string; text: string } | null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const INCIDENT_LABELS: Record<string, string> = {
  pollution: "Pollution (discoloured water, smell, foam, sewage)", fish_kill: "Dead or gasping fish",
  algae: "Algal bloom", invasive: "Invasive species (e.g. signal crayfish, Himalayan balsam)", other: "Something else",
};
export function validateIncident(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "invalid report";
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !UUID.test(b.id)) return "id must be a UUID";
  if (typeof b.kind !== "string" || !Object.prototype.hasOwnProperty.call(INCIDENT_LABELS, b.kind)) return "invalid kind";
  if (b.note != null && (typeof b.note !== "string" || b.note.length > 1000)) return "note must be at most 1000 characters";
  for (const [key, min, max] of [["latitude", -90, 90], ["longitude", -180, 180], ["accuracy_m", 0, Infinity]] as const) {
    const v = b[key];
    if (v != null && (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)) return `invalid ${key}`;
  }
  if (b.venue_id != null && (typeof b.venue_id !== "string" || b.venue_id.length > 64)) return "invalid venue_id";
  if (typeof b.photo_count !== "number" || !Number.isInteger(b.photo_count) || b.photo_count < 0 || b.photo_count > 3) return "photo_count must be 0 to 3";
  if (b.created_at !== undefined && (typeof b.created_at !== "string" || !Number.isFinite(Date.parse(b.created_at)))) return "invalid created_at";
  return null;
}
export function incidentBody(body: unknown): IncidentReport {
  const b = body as IncidentReport;
  return { id: b.id.toLowerCase(), ...(b.created_at === undefined ? {} : { created_at: b.created_at }), kind: b.kind,
    note: b.note ?? null, latitude: b.latitude ?? null, longitude: b.longitude ?? null,
    accuracy_m: b.accuracy_m ?? null, venue_id: b.venue_id ?? null, photo_count: b.photo_count };
}
const line = (v: unknown) => plainLine(v, 5000);
export function incidentEmail(report: IncidentReport, venueName: string | null, photoUrls: string[]) {
  const label = INCIDENT_LABELS[report.kind];
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(report.created_at!));
  const at = (type: string) => parts.find(p => p.type === type)?.value;
  const when = `${at("day")} ${at("month")} ${at("year")}, ${at("hour")}:${at("minute")}`;
  const positioned = report.latitude != null && report.longitude != null;
  const position = positioned ? `${report.latitude}, ${report.longitude}${report.accuracy_m == null ? "" : ` (within ${Math.round(report.accuracy_m)} m)`} https://www.google.com/maps?q=${report.latitude},${report.longitude}` : "not given";
  return {
    subject: `Incident report: ${label}${venueName ? ` at ${line(venueName)}` : ""}`,
    text: `An angler using It's Catching reports: ${label}\nWhen: ${when}\nWater: ${venueName ? line(venueName) : "not named"}\nPosition: ${position}\nNote: ${line(report.note) || "none"}\nPhotos (links work for 7 days):\n${photoUrls.length ? photoUrls.map(line).join("\n") : "none"}\n\nSent for the angler by It's Catching. This does not replace a call to the Environment Agency incident hotline (0800 80 70 60) or Natural Resources Wales (0300 065 3000).`,
  };
}
export interface IncidentDeps {
  claim(report: IncidentReport): Promise<{status: number; error?: string; report?: IncidentReport}>;
  forward(report: IncidentReport): Promise<{status: number; error?: string; recipient?: string}>;
  stamp(id: string, recipient: string): Promise<void>;
}
/** Claim locks the report id and consumes the existing quota only for the first insert. */
export async function runIncident(body: unknown, deps: IncidentDeps) {
  const error = validateIncident(body);
  if (error) return { status: 400, body: { error } };
  const claimed = await deps.claim(incidentBody(body));
  if (claimed.status !== 200 || !claimed.report) return { status: claimed.status, body: { error: claimed.error ?? "Internal error" } };
  const report = claimed.report;
  if (report.forwarded_at) return { status: 200, body: { forwarded_to: report.forwarded_to ?? [] } };
  const forwarded = await deps.forward(report);
  if (forwarded.status !== 200 || !forwarded.recipient) return { status: forwarded.status, body: { error: forwarded.error ?? "forward failed" } };
  await deps.stamp(report.id, forwarded.recipient);
  return { status: 200, body: { forwarded_to: [forwarded.recipient] } };
}
