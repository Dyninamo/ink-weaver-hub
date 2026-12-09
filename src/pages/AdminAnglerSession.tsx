// Prompt 293 — /admin/anglers/:anglerId/sessions/:sessionId: one session, read-only, logged.
// Fed only from admin-view-diary. No edit, move, delete, share or end control, and nothing here
// (or in the reused map, which is read-only) writes, uploads or recomputes on mount.
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import AdminDiaryFrame from "@/components/admin/AdminDiaryFrame";
import SessionTrailMap from "@/components/diary/SessionTrailMap";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { openSession } from "@/services/adminDiary";
import { formatEventTime } from "@/lib/eventTime";
import { normaliseFliesOnCast } from "@/services/diaryService";
import type { SessionEvent } from "@/services/diaryService";

function describe(e: SessionEvent): { title: string; detail: string } {
  const any = e as any;
  if (e.event_type === "catch") {
    return {
      title: [any.quantity > 1 ? `${any.quantity} ×` : null, e.species || "Fish", any.weight_display].filter(Boolean).join(" "),
      detail: [e.fly_pattern && `on ${e.fly_pattern}${any.fly_size ? ` #${any.fly_size}` : ""}`, any.retrieve, any.depth_zone, any.spot, any.kept_released].filter(Boolean).join(" · "),
    };
  }
  if (e.event_type === "got_away") return { title: "Lost a fish", detail: [e.fly_pattern, any.got_away_stage].filter(Boolean).join(" · ") };
  if (e.event_type === "blank") return { title: "Blank", detail: [any.blank_reason].filter(Boolean).join(" · ") };
  if (e.event_type === "change") return { title: "Set-up change", detail: [any.change_reason, any.line_type, any.retrieve].filter(Boolean).join(" · ") };
  return { title: String(e.event_type), detail: "" };
}

export default function AdminAnglerSession() {
  const { anglerId = "", sessionId = "" } = useParams();
  const { isAdmin } = useIsAdmin();
  const q = useQuery({
    queryKey: ["admin-diary", "session", anglerId, sessionId], queryFn: () => openSession(anglerId, sessionId),
    enabled: isAdmin && !!anglerId && !!sessionId, retry: false, refetchOnWindowFocus: false,
  });
  const d = q.data;
  const s = d?.session as any;
  const name = d?.angler.display_name || "this angler";
  const centre = s?.latitude != null && s?.longitude != null ? { lat: Number(s.latitude), lon: Number(s.longitude) } : null;

  return (
    <AdminDiaryFrame
      title={d ? `${s.venue_name || "No venue"} · ${s.session_date ?? ""}` : "Session"} viewing={d ? name : "this angler"}
      backTo={{ to: `/admin/anglers/${anglerId}`, label: "Sessions" }}
      isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}
    >
      {d && (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Start", s.start_time ? formatEventTime(s.start_time) : "?"],
              ["End", s.is_active ? "Running" : s.end_time ? formatEventTime(s.end_time) : "?"],
              ["Fish", d.summary ? String(d.summary.total_fish ?? 0) : String(d.events.filter((e) => e.event_type === "catch").length)],
              ["Fish per hour", d.summary?.fish_per_hour != null ? Number(d.summary.fish_per_hour).toFixed(1) : "–"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-border bg-card p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="text-lg font-semibold text-card-foreground">{v}</dd>
              </div>
            ))}
          </dl>
          {s.notes && <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-3 text-sm text-card-foreground">{s.notes}</p>}

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">Timeline</h2>
            {d.events.length === 0 && <p className="text-sm text-muted-foreground">No events.</p>}
            <ol className="divide-y divide-border rounded-xl border border-border bg-card">
              {d.events.map((e) => {
                const t = describe(e);
                return (
                  <li key={e.id} className="flex gap-3 p-3">
                    <span className="w-12 shrink-0 font-mono text-sm text-muted-foreground">{e.event_time ? formatEventTime(e.event_time) : ""}</span>
                    <span className="min-w-0">
                      <span className="block font-medium text-card-foreground">{t.title}</span>
                      {t.detail && <span className="block text-sm text-muted-foreground">{t.detail}</span>}
                      {(e as any).notes && <span className="block text-sm text-muted-foreground">{(e as any).notes}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">Map</h2>
            <SessionTrailMap sessionId={sessionId} trail={d.trail} events={d.events} readOnly fallbackCentre={centre} />
          </section>

          {d.rods.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">Rods</h2>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {d.rods.map((r) => (
                  <li key={r.id} className="p-3 text-sm">
                    <span className="block font-medium text-card-foreground">
                      {r.name || `Rod ${Number(r.rod_index) + 1}`}
                      {r.rod_weight ? ` · #${r.rod_weight}` : ""}{r.rod_length_ft ? ` · ${r.rod_length_ft} ft` : ""}
                    </span>
                    <span className="block text-muted-foreground">
                      {[r.line_name || r.line_profile, r.style,
                        Object.values(normaliseFliesOnCast(r.flies_on_cast) ?? {}).map((f: any) => f?.pattern).filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {Array.isArray(s.weather_log) && s.weather_log.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">Weather</h2>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {(s.weather_log as any[]).map((w, i) => (
                  <li key={i} className="flex gap-3 p-3 text-sm">
                    <span className="w-12 shrink-0 font-mono text-muted-foreground">{w.time}</span>
                    <span className="text-card-foreground">
                      {[w.temp != null && `${w.temp}°C`, w.wind_speed != null && `${w.wind_speed} mph ${w.wind_dir ?? ""}`, w.conditions].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </AdminDiaryFrame>
  );
}
