// 312: the one advice card, used by /queries and /results so the two cannot differ.
// Sections, headings and order are those of docs/ADVICE_SCREEN_SPEC.md section 4; a section
// with no content is left out. Screen size changes the layout only.
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { VenueAdviceResponse } from "@/services/adviceService";
import { MPH_PER_MS } from "@/services/adviceService";
import { prettyDate } from "@/lib/shared/advice_date";
import { clock, compassPoint, monthOf, oneDp, planKindLabel, ratingLabel, shortDate, tierLabel } from "./adviceText";

const CatchMap = lazy(() => import("@/components/FishingMap"));

export interface GhillieChip {
  category: "swap_in" | "change_line" | "retrieve" | "spot" | "method";
  label: string;
  detail?: string;
}
export interface GhillieAnswer {
  status: "loading" | "ok" | "failed";
  narrative?: string | null;
  chips?: GhillieChip[] | null;
  confidence?: string | null;
}
export const GHILLIE_UNAVAILABLE = "The Ghillie's written answer is not available right now.";

function Section({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 data-advice-heading className="text-[11px] uppercase tracking-wider font-semibold text-primary">{title}</h2>
          {right}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono text-right">{children}</span>
    </div>
  );
}

const CHIP_CLASS: Record<string, string> = {
  swap_in: "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400",
  change_line: "border-sky-500/40 bg-sky-500/5 text-sky-700 dark:text-sky-400",
  retrieve: "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
  spot: "border-violet-500/40 bg-violet-500/5 text-violet-700 dark:text-violet-400",
};

/** Section 2. Also shown alone when there is no venue to build a card for. */
export function GhillieSays({ ghillie }: { ghillie: GhillieAnswer }) {
  const paragraphs = (ghillie.narrative ?? "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  const chips = ghillie.chips ?? [];
  return (
    <Section
      title="Ghillie says"
      className="border-primary/30 bg-primary/[0.02]"
      right={ghillie.status === "ok" && ghillie.confidence ? (
        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
          {ghillie.confidence} confidence
        </span>
      ) : undefined}
    >
      {ghillie.status === "loading" && (
        <div className="space-y-2" aria-live="polite">
          <div className="h-2 w-2/3 bg-muted animate-pulse rounded" />
          <div className="h-2 w-1/2 bg-muted animate-pulse rounded" />
          <p className="text-xs text-muted-foreground pt-1">The Ghillie is thinking…</p>
        </div>
      )}
      {ghillie.status === "failed" && <p className="text-sm text-muted-foreground">{GHILLIE_UNAVAILABLE}</p>}
      {ghillie.status === "ok" && (
        <>
          {paragraphs.map((t, i) => <p key={i} className="text-sm leading-relaxed">{t}</p>)}
          {chips.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Try this</p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip, i) => (
                  <span
                    key={i}
                    title={chip.detail}
                    className={cn("px-2.5 py-1 rounded-full text-xs border inline-flex items-center gap-1", CHIP_CLASS[chip.category] ?? "border-border text-foreground")}
                  >
                    {chip.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setWide(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return wide;
}

export interface AdviceCardProps {
  advice: VenueAdviceResponse;
  /** The written answer; omitted when there is none to show. */
  ghillie?: GhillieAnswer | null;
  /** "No date in your question - showing today (…)." / "Showing …." */
  dateNote?: string | null;
  county?: string | null;
  /** The days-ahead forecast list (310), shown under Conditions. */
  forecast?: ReactNode;
}

export default function AdviceCard({ advice: a, ghillie, dateNote, county, forecast }: AdviceCardProps) {
  const wide = useWideScreen();
  const month = monthOf(a.date);
  const w = a.weather ?? null;
  const hasWeather = !!w && a.forecast_available !== false;
  const closed = a.season_status?.open === false;
  const plan = a.tactical_plan ?? [];
  const river = a.river_conditions ?? null;
  const riverReading = river?.level ?? river?.flow ?? null;
  const dd = a.diary_detail ?? null;
  const flies = (a.venue_flies ?? []).slice(0, 12);
  const spots = (a.top_spots ?? []).slice(0, 10);
  const hatches = a.monthly_hatches ?? [];
  const tips = (a.venue_tips ?? []).slice(0, 6);

  const headerLine = [a.date ? prettyDate(a.date) : "", county ?? a.venue?.county ?? "", planKindLabel(a.plan_kind)].filter(Boolean).join(" · ");

  const windMean = typeof w?.wind_mean_ms === "number" ? Math.round(w.wind_mean_ms * MPH_PER_MS) : null;
  const windMax = typeof w?.wind_max_ms === "number" ? Math.round(w.wind_max_ms * MPH_PER_MS) : null;
  const windFrom = compassPoint(w?.wind_direction_deg) || w?.engine_bands?.wind_dir_sector || "";
  const windText = [
    windMean != null ? `${windMean} mph` : "",
    windMax != null ? `up to ${windMax} mph` : "",
    windFrom ? `from ${windFrom}` : "",
  ].filter(Boolean).join(", ");
  const rise = clock(w?.sunrise ?? a.sunrise), set = clock(w?.sunset ?? a.sunset);

  const footer = [
    tierLabel(a.confidence_tier),
    a.n_reports != null ? `${a.n_reports} ${a.n_reports === 1 ? "report" : "reports"}` : "",
    a.confidence_score != null ? `score ${a.confidence_score}` : "",
    a.slice_built_at ? `data from ${shortDate(a.slice_built_at)}` : "",
  ].filter(Boolean);

  const catchPoints = dd?.points ?? [];
  const hasCatches = !!dd && (dd.n_catches > 0 || catchPoints.length > 0 || (dd.month_flies?.length ?? 0) > 0);
  const notRecorded = (v: string) => (v === "not_recorded" ? "not recorded" : v);

  return (
    <div className="space-y-4" data-testid="advice-card">
      {/* 0 Header */}
      <header className="space-y-0.5">
        <h1 className="text-xl font-semibold tracking-tight">{a.venue?.name ?? "Advice"}</h1>
        {headerLine && <p className="text-sm text-muted-foreground">{headerLine}</p>}
        {dateNote && <p className="text-xs text-muted-foreground">{dateNote}</p>}
      </header>

      {/* 1 Notices */}
      {!hasWeather && a.forecast_note && (
        <p className="text-xs px-3 py-2 rounded-md bg-muted/50 text-muted-foreground">{a.forecast_note}</p>
      )}

      {/* 2 Ghillie says */}
      {ghillie && <GhillieSays ghillie={ghillie} />}

      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 lg:items-start">
        <div className="space-y-4">
          {/* 3 Season and rules */}
          {closed && (
            <p className="text-sm font-medium px-3 py-2 rounded-md border border-destructive/30 bg-destructive/5 text-foreground">
              {a.plan_message || "Closed on this date."}
            </p>
          )}
          {a.rules_line && (
            <Section title="Fishery rules">
              <p className="text-sm leading-relaxed">{a.rules_line}</p>
            </Section>
          )}

          {/* 4 Conditions */}
          {(hasWeather || forecast) && (
            <Section title="Conditions">
              {hasWeather && (
                <div className="space-y-1">
                  {w!.temp_min_c != null && w!.temp_max_c != null ? (
                    <Row label="Temperature">
                      {oneDp(w!.temp_min_c)} to {oneDp(w!.temp_max_c)} °C{w!.temp_avg_c != null ? ` (mean ${oneDp(w!.temp_avg_c)} °C)` : ""}
                    </Row>
                  ) : w!.temp_avg_c != null ? (
                    <Row label="Temperature">{oneDp(w!.temp_avg_c)} °C</Row>
                  ) : null}
                  {windText && <Row label="Wind">{windText}</Row>}
                  {w!.cloud_cover_pct != null && <Row label="Cloud">{Math.round(w!.cloud_cover_pct)}%</Row>}
                  {w!.pressure_hpa != null && <Row label="Pressure">{Math.round(w!.pressure_hpa)} hPa</Row>}
                  {w!.precip_mm != null && <Row label="Rain">{w!.precip_mm} mm</Row>}
                  {rise && set && <Row label="Sun">{rise} to {set}</Row>}
                  {w!.water_temp_c != null && <Row label="Water">about {oneDp(w!.water_temp_c)} °C (estimate)</Row>}
                </div>
              )}
              {hasWeather && a.weather_credit && <p className="text-[11px] text-muted-foreground">{a.weather_credit}</p>}
              {forecast}
            </Section>
          )}

          {/* 5 River conditions */}
          {(river || a.river_note) && (
            <Section
              title="River conditions"
              right={river?.state_label ? <span className="text-[10px] text-muted-foreground">{river.state_label}</span> : undefined}
            >
              {river ? (
                <>
                  <div className="space-y-1">
                    {river.level?.latest != null && (
                      <Row label="Level">
                        {Number(river.level.latest).toFixed(2)} {river.level.unit ?? "m"}{river.level.trend ? ` · ${river.level.trend}` : ""}
                      </Row>
                    )}
                    {river.flow?.latest != null && (
                      <Row label="Flow">
                        {Number(river.flow.latest).toFixed(2)} {river.flow.unit ?? "m³/s"}{river.flow.trend ? ` · ${river.flow.trend}` : ""}
                      </Row>
                    )}
                    {river.recent_rain_mm_7d != null && <Row label="Rain, last 7 days">{river.recent_rain_mm_7d} mm</Row>}
                    {river.forecast_rain_mm_ahead != null && <Row label="Rain ahead">{river.forecast_rain_mm_ahead} mm</Row>}
                    {river.projected_trend && <Row label="Trend for the day">{river.projected_trend}</Row>}
                  </div>
                  {river.advice && <p className="text-sm text-muted-foreground leading-relaxed">{river.advice}</p>}
                  {(river.station?.label || riverReading?.latest_date) && (
                    <p className="text-xs text-muted-foreground">
                      {river.station?.label ? `Gauge: ${river.station.label}` : "Gauge"}
                      {riverReading?.latest_date ? ` · reading from ${shortDate(riverReading.latest_date)}` : ""}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{a.river_note}</p>
              )}
            </Section>
          )}

          {/* 6 Read of the day */}
          {a.read_text && (
            <Section title="Read of the day">
              <p className="text-sm leading-relaxed">{a.read_text}</p>
            </Section>
          )}
        </div>

        <div className="space-y-4">
          {/* 7 Tactical plan */}
          {plan.length > 0 ? (
            <Section title="Tactical plan">
              <div className="space-y-3">
                {plan.map((row, i) => (
                  <div key={i} className="rounded-md border border-border p-3 space-y-1.5">
                    <p className="text-sm font-semibold whitespace-pre-line">{row.label}</p>
                    <dl className="grid grid-cols-[3.5rem_1fr] gap-x-2 gap-y-1 text-sm">
                      <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Rig</dt>
                      <dd>{row.rig}</dd>
                      <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Flies</dt>
                      <dd>{row.flies}</dd>
                      <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Where</dt>
                      <dd>{row.where}</dd>
                      <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Why</dt>
                      <dd className="text-muted-foreground">{row.why}</dd>
                      {(row.notes?.length ?? 0) > 0 && (
                        <>
                          <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Note</dt>
                          <dd className="text-muted-foreground">{row.notes!.join(" · ")}</dd>
                        </>
                      )}
                    </dl>
                  </div>
                ))}
              </div>
            </Section>
          ) : !closed && a.plan_message ? (
            <Section title="Tactical plan">
              <p className="text-sm">{a.plan_message}</p>
            </Section>
          ) : null}

          {/* 8 Top flies */}
          {flies.length > 0 && (
            <Section title={`Top flies for ${month}`}>
              <div className="space-y-1.5">
                {flies.map((f, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 text-sm">
                    <span>{f.n}</span>
                    {f.r && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{ratingLabel(f.r)}</span>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>

      {/* 9 Where to fish today */}
      {spots.length > 0 && (
        <Section title="Where to fish today">
          <div className="space-y-1.5">
            {spots.map((s, i) => (
              <div key={i} className="flex items-center justify-between gap-3 text-sm">
                <span>{s.name}</span>
                {s.mentions != null && <span className="text-xs text-muted-foreground font-mono">{s.mentions} mentions</span>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 10 Hatches */}
      {hatches.length > 0 && (
        <Section title={`Hatches in ${month}`}>
          <div className="space-y-1.5">
            {hatches.map((h, i) => (
              <div key={i} className="text-sm">
                <span>{h.species}</span>
                {h.family && <span className="text-muted-foreground"> · {h.family}</span>}
                {h.time_of_day && <p className="text-xs text-muted-foreground">{h.time_of_day}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 11 Month on this water type */}
      {a.monthly_narrative && (
        <Section title={`${month} on this water type`}>
          <p className="text-sm leading-relaxed">{a.monthly_narrative}</p>
        </Section>
      )}

      {/* 12 Venue notes */}
      {tips.length > 0 && (
        <Section title="Venue notes">
          <div className="space-y-3">
            {tips.map((t, i) => (
              <div key={i}>
                <p className="text-sm font-semibold">{t.title}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{t.content}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 13 Your catches here */}
      {hasCatches && (
        <Section title="Your catches here">
          <p className="text-sm">
            {dd!.n_catches > 0
              ? `${dd!.n_catches} fish from ${dd!.n_sessions} ${dd!.n_sessions === 1 ? "session" : "sessions"} logged here in ${month}.`
              : `No catches logged here in ${month} yet; ${catchPoints.length} across the year.`}
          </p>
          {(dd!.month_flies?.length ?? 0) > 0 && (
            <p className="text-sm"><span className="text-muted-foreground">Flies: </span>{dd!.month_flies.map((f) => `${f.fly} · ${f.n}`).join(", ")}</p>
          )}
          {(dd!.depth_retrieve?.length ?? 0) > 0 && (
            <div className="space-y-1">
              {dd!.depth_retrieve.slice(0, 3).map((r, i) => (
                <p key={i} className="text-sm">
                  {[r.depth_zone, r.retrieve, r.line_type].map(notRecorded).join(" · ")}: {r.n_catches} fish
                </p>
              ))}
            </div>
          )}
          {dd!.best_hours && (
            <p className="text-sm">Most fish {dd!.best_hours.from}:00 to {dd!.best_hours.to + 1}:00.</p>
          )}
          {wide && catchPoints.length > 0 && (
            <Suspense fallback={null}>
              <CatchMap
                venueName={a.venue?.name ?? ""}
                locations={catchPoints.map((p) => ({
                  name: p.fly_name || p.species || "Catch",
                  coordinates: [p.latitude, p.longitude] as [number, number],
                  type: "hotSpot" as const,
                  description: [p.species, monthOf(`0000-${String(p.month).padStart(2, "0")}`), p.year].filter(Boolean).join(" · "),
                }))}
              />
            </Suspense>
          )}
          <p className="text-xs text-muted-foreground">From anglers who share their diary. No angler or session is shown.</p>
        </Section>
      )}

      {/* 14 Footer */}
      {footer.length > 0 && <p className="text-xs text-muted-foreground text-center">{footer.join(" · ")}</p>}
    </div>
  );
}
