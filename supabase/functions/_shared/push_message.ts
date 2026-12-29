export interface PushAlert { alert_id: string | number; user_id: string; venue_id: string; kind: string; title: string; body: string; for_date: string }
/** Exactly the fcm body pinned by master's push_message_cases.json. */
export function buildFcmMessage(a: PushAlert, token: string) {
  return { message: {
    token,
    notification: { title: a.title, body: a.body },
    data: { alert_id: String(a.alert_id), kind: a.kind, venue_id: a.venue_id, for_date: a.for_date },
    android: { collapse_key: a.venue_id, priority: "normal", notification: { channel_id: "alerts", tag: a.venue_id } },
  } };
}
export interface ServiceAccount { project_id: string; client_email: string; private_key: string; token_uri: string }
/** Compatibility parser only: runtime credentials are held by the Firebase connection. */
export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const a = JSON.parse(raw);
    return a && ["project_id", "client_email", "private_key", "token_uri"].every(k => typeof a[k] === "string" && a[k].trim()) ? a : null;
  } catch { return null; }
}
export function validateAlerts(body: unknown): PushAlert[] | null {
  if (!body || typeof body !== "object" || !Array.isArray((body as {alerts?: unknown}).alerts)) return null;
  const alerts = (body as { alerts: unknown[] }).alerts;
  for (const value of alerts) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const a = value as Record<string, unknown>;
    if (!((typeof a.alert_id === "string" && a.alert_id.length > 0) || (typeof a.alert_id === "number" && Number.isFinite(a.alert_id)))) return null;
    for (const field of ["user_id", "venue_id", "kind", "title", "body", "for_date"]) {
      if (typeof a[field] !== "string" || !a[field] || (a[field] as string).length > 4096) return null;
    }
  }
  const seen = new Set<string>();
  return (alerts.slice(0, 500) as PushAlert[]).filter(a => {
    const id = String(a.alert_id);
    if (seen.has(id)) return false;
    seen.add(id); return true;
  });
}
export interface PushDevice { user_id: string; token: string }
export async function deliverAlerts(alerts: PushAlert[], devices: PushDevice[], deps: {
  send(alert: PushAlert, token: string): Promise<{status: number; unregistered: boolean}>;
  remove(token: string): Promise<void>;
  log(status: number): void;
}) {
  const stale = new Set<string>();
  const results = [];
  for (const alert of alerts) {
    const result = { alert_id: alert.alert_id, sent: 0, failed: 0, unregistered: 0 };
    for (const device of devices.filter(d => d.user_id === alert.user_id)) {
      if (stale.has(device.token)) { result.unregistered++; continue; }
      try {
        const response = await deps.send(alert, device.token);
        if (response.status === 200) result.sent++;
        else if (response.status === 404 || response.unregistered) {
          await deps.remove(device.token); stale.add(device.token); result.unregistered++;
        } else { result.failed++; deps.log(response.status); }
      } catch { result.failed++; deps.log(0); }
    }
    results.push(result);
  }
  return results;
}
