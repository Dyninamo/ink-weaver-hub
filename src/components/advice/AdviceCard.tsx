// 312: the one advice card (313: in the house look, spec section 6), used by /queries and /results so the two cannot differ.
// Sections, headings and order are those of docs/ADVICE_SCREEN_SPEC.md section 4; a section
// with no content is left out. Screen size changes the layout only.
import { Button } from "@/components/ui/button";
import type { GhillieAccess } from "@/lib/ghillieAccess";
import { OBJECTION } from "@/lib/legal";
import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { VenueAdviceResponse } from "@/services/adviceService";
import { MPH_PER_MS } from "@/services/adviceService";
import { prettyDate } from "@/lib/shared/advice_date";
import { clock, compassPoint, monthOf, oneDp, planKindLabel, shortDate, tierLabel } from "./adviceText";

import { diaryLines } from "./diaryLines";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { wholeRiverNote } from "@/lib/beatChoice";

const CatchMap = lazy(() => import("@/components/FishingMap"));

export interface GhillieChip {
  category: "swap_in" | "change_line" | "retrieve" | "spot" | "method";
  label: string;
  detail?: string;
}
export interface GhillieAnswer {
  status: "loading" | "ok" | "failed";
  needs_access?: boolean;
  onAccess?: (choice: GhillieAccess) => void;
  narrative?: string | null;
  chips?: GhillieChip[] | null;
  confidence?: string | null;
}
export const GHILLIE_UNAVAILABLE = "The Ghillie's written answer is not available right now.";

// 313: the house look (docs/ADVICE_SCREEN_SPEC.md section 6). One card; the colours are the
// tokens in src/styles/tokens.css, so the dusk theme follows without anything here changing.
const INK900 = "text-[color:var(--ink-900)]";
const INK700 = "text-[color:var(--ink-700)]";
const INK500 = "text-[color:var(--ink-500)]";
const GILD700 = "text-[color:var(--gild-700)]";
const RULE = "border-[color:var(--paper-200)]";
const PROSE = `text-[14px] leading-[1.5] ${INK900}`;
const BLOCK = "rounded-[6px] bg-[var(--paper-100)]";
const LABEL = `text-[10px] font-bold uppercase tracking-[0.14em] ${INK500}`;
const CARD_STYLE: CSSProperties = {
  background: "var(--paper-50)",
  border: "1px solid var(--paper-200)",
  borderLeft: "3px solid var(--gild-500)",
  borderRadius: 6,
  padding: 20,
};
// The phone's warning colour (#B15A2E day, #C9704A dusk) is the existing --event-lost token.
const WARN = "var(--event-lost)";

export const RATING_COLOURS: Record<string, string> = {
  CANONICAL: "#E8788A", STRONG: "#4A6741", MEDIUM: "#A8A23B", EMERGING: "#C28F5B", ANECDOTAL: "#6B7280", "WT-ONLY": "#7A8AA5",
};
const ratingKey = (r: string): string => r.trim().toUpperCase().replace(/[_\s]+/g, "-");
const ratingColour = (r: string): string => RATING_COLOURS[ratingKey(r)] ?? RATING_COLOURS.ANECDOTAL;

function Shell({ children, testId }: { children: ReactNode; testId?: string }) {
  return <div data-testid={testId} data-advice-card style={CARD_STYLE}>{children}</div>;
}

function Section({ title, right, children, first }: { title: string; right?: ReactNode; children: ReactNode; first?: boolean }) {
  return (
    <section className={cn(!first && `mt-4 pt-[14px] border-t ${RULE}`)}>
      <div className="flex items-center justify-between gap-3 mb-[10px]">
        <h2 data-advice-heading className={LABEL}>{title}</h2>
        {right}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Notice({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <p
      className={`mt-3 px-3 py-2 rounded-[4px] bg-[var(--paper-100)] text-[12px] ${warn ? `font-semibold ${INK900}` : INK700}`}
      style={{ borderLeft: `3px solid ${warn ? WARN : "var(--gild-500)"}` }}
    >
      {children}
    </p>
  );
}

/** A paper-100 block of label and value rows, with a rule between rows. */
function Rows({ children }: { children: ReactNode }) {
  return <div className={`${BLOCK} px-3 divide-y divide-[color:var(--paper-200)]`}>{children}</div>;
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 py-2">
      <span className={`w-[92px] shrink-0 text-[12px] font-bold ${INK700}`}>{label}</span>
      <span className={`text-[13px] tabular-nums ${INK900}`}>{children}</span>
    </div>
  );
}

function GhillieSection({ ghillie, first }: { ghillie: GhillieAnswer; first?: boolean }) {
  const paragraphs = (ghillie.narrative ?? "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  const chips = ghillie.needs_access ? [] : ghillie.chips ?? [];
  return (
    <Section
      title="Ghillie says"
      first={first}
      right={ghillie.status === "ok" && ghillie.confidence ? (
        <span className={`text-[10px] font-bold uppercase tracking-[0.14em] ${GILD700}`}>{ghillie.confidence} confidence</span>
      ) : undefined}
    >
      {ghillie.status === "loading" && (
        <div className="space-y-2" aria-live="polite">
          <div className="h-2 w-2/3 bg-[var(--paper-200)] animate-pulse rounded" />
          <div className="h-2 w-1/2 bg-[var(--paper-200)] animate-pulse rounded" />
          <p className={`text-[12px] italic pt-1 ${INK500}`}>The Ghillie is thinking…</p>
        </div>
      )}
      {ghillie.status === "failed" && <p className={`text-[14px] leading-[1.5] ${INK500}`}>{GHILLIE_UNAVAILABLE}</p>}
      {ghillie.status === "ok" && (
        <>
          {paragraphs.map((t, i) => <p key={i} className={PROSE}>{t}</p>)}
          {ghillie.needs_access && ghillie.onAccess && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => ghillie.onAccess?.("boat")}>From a boat</Button>
              <Button variant="outline" onClick={() => ghillie.onAccess?.("bank")}>From the bank</Button>
            </div>
          )}
          {chips.length > 0 && (
            <div className="pt-1">
              <p className={`${LABEL} mb-2`}>Try this</p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip, i) => (
                  <span
                    key={i}
                    title={chip.detail}
                    className={`px-2.5 py-1 rounded-full text-[12px] border ${RULE} bg-[var(--paper-100)] ${INK900}`}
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

/** Section 2 as a card of its own, for when there is no venue to build a card for. */
export function GhillieSays({ ghillie }: { ghillie: GhillieAnswer }) {
  return <Shell><GhillieSection ghillie={ghillie} first /></Shell>;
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
  // 334: the service has no level/children metadata; read only the chosen water's visible directory rows.
  const riverBeats = useQuery({
    queryKey: ["whole-river-beats", a.venue?.venue_id],
    enabled: !!a.venue?.venue_id && a.venue.venue_id !== "__home__",
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const id = a.venue!.venue_id;
      const { data: venue, error } = await supabase.from("venues_new").select("level").eq("venue_id", id).maybeSingle();
      if (error) throw error;
      if (venue?.level !== "river") return false;
      const { data: children, error: childrenError } = await supabase.from("venues_new").select("venue_id, level").eq("parent_id", id).eq("is_active", true);
      if (childrenError) throw childrenError;
      if (children?.some(c => c.level === "beat")) return true;
      const sections = (children ?? []).filter(c => c.level === "section").map(c => c.venue_id);
      if (!sections.length) return false;
      const { data: beats, error: beatsError } = await supabase.from("venues_new").select("venue_id").in("parent_id", sections).eq("level", "beat").eq("is_active", true).limit(1);
      if (beatsError) throw beatsError;
      return !!beats?.length;
    },
  });
  const month = monthOf(a.date);
  const w = a.weather ?? null;
  const hasWeather = !!w && a.forecast_available !== false;
  const closed = typeof a.season_status === "string" ? ["closed", "migratory_only"].includes(a.season_status) : a.season_status?.open === false;
  const plan = a.tactical_plan ?? [];
  const river = a.river_conditions ?? null;
  const riverReading = river?.level ?? river?.flow ?? null;
  const dd = a.diary_detail ?? null;
  const flies = (a.venue_flies ?? []).slice(0, 12);
  const spots = (a.top_spots ?? []).slice(0, 10);
  const hatches = a.monthly_hatches ?? [];
  const tips = (a.venue_tips ?? []).slice(0, 6);

  // 341: size and weight for the day, by fly name
  const dressed = new Map((a.flies_today ?? []).map((f) => [f.name.toLowerCase(), [f.size ? `size ${f.size}` : "", f.weight ?? ""].filter(Boolean).join(" · ")]));
  const changedToday = (a.changed_today ?? []).slice(0, 3);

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
    a.n_reports >= 1 ? `${a.n_reports} ${a.n_reports === 1 ? "report" : "reports"}` : "",
    a.confidence_score != null ? `score ${a.confidence_score}` : "",
    a.slice_built_at ? `data from ${shortDate(a.slice_built_at)}` : "",
  ].filter(Boolean);

  const catchPoints = dd?.points ?? [];
  const diary = diaryLines(dd, month);

  return (
    <Shell testId="advice-card">
      {/* 333: all safety lines first, before the date, never folded or cut. */}
      {!closed && (a.safety_lines ?? []).map(line => (
        <div key={line.id} data-advice-safety={line.id} className="mb-3 rounded-[4px] px-3 py-3 text-[14px] leading-normal"
          style={line.kind === "stop" ? { background: "var(--rose-700)", color: "var(--paper-50)", borderLeft: "4px solid var(--rose-500)" }
            : line.kind === "warning" ? { background: "var(--paper-100)", color: "var(--event-lost)", borderLeft: "4px solid var(--event-lost)" }
            : { color: "var(--ink-900)" }}>
          <strong>{line.title}</strong><p>{line.text}</p>
        </div>
      ))}
      {a.species_note && <p className={`${PROSE} mb-3`}>{a.species_note.text}</p>}
      {riverBeats.data === true && a.venue && <p className={`text-[12px] ${INK700} mb-3`}>{wholeRiverNote(a.venue.name)}</p>}
      {/* 0 Header */}
      <header>
        <h1 className={`text-[22px] font-bold leading-tight ${INK900}`}>{a.venue?.name ?? "Advice"}</h1>
        {headerLine && <p className={`text-[12px] mt-0.5 ${GILD700}`}>{headerLine}</p>}
        <div className={`mt-3 border-t ${RULE}`} />
        {dateNote && <p className={`text-[12px] italic mt-2 ${INK700}`}>{dateNote}</p>}
      </header>

      {/* 1 Notices */}
      {!closed && !hasWeather && a.forecast_note && <Notice>{a.forecast_note}</Notice>}

      {/* 2 Ghillie says */}
      {!closed && ghillie && <GhillieSection ghillie={ghillie} />}

      <div className="lg:grid lg:grid-cols-2 lg:gap-x-8 lg:items-start">
        <div>
          {/* 3 Season and rules */}
          {closed && <Notice warn>{a.plan_message || "Closed on this date."}</Notice>}
          {a.rules_line && (
            <Section title="Fishery rules">
              <p className={PROSE}>{a.rules_line}</p>
            </Section>
          )}

          {/* 4 Conditions */}
          {!closed && (hasWeather || forecast) && (
            <Section title="Conditions">
              {hasWeather && (
                <Rows>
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
                  {w!.precip_mm != null && <Row label="Precip">{w!.precip_mm} mm</Row>}
                  {rise && set && <Row label="Sun">{rise} to {set}</Row>}
                  {w!.water_temp_c != null && <Row label="Water">about {oneDp(w!.water_temp_c)} °C (estimate)</Row>}
                </Rows>
              )}
              {hasWeather && a.weather_credit && <p className={`text-[11px] ${INK500}`}>{a.weather_credit}</p>}
              {forecast}
            </Section>
          )}

          {/* 5 River conditions */}
          {!closed && (river || a.river_note) && (
            <Section title="River conditions">
              {river ? (
                <>
                  <Rows>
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
                    {river.recent_rain_mm_7d != null && <Row label="Rain (7d)">{river.recent_rain_mm_7d} mm</Row>}
                    {river.forecast_rain_mm_ahead != null && <Row label="Rain ahead">{river.forecast_rain_mm_ahead} mm</Row>}
                  </Rows>
                  {river.state_label && <p className={`text-[13px] font-bold ${INK900}`}>{river.state_label}</p>}
                  {river.band_source === "rain" && river.band !== "unknown" && (
                    <p className={`text-[11px] ${INK500}`}>Estimated from rain; no gauge record here.</p>
                  )}
                  {river.advice && <p className={PROSE}>{river.advice}</p>}
                  {(river.station?.label || riverReading?.latest_date) && (
                    <p className={`text-[11px] ${INK500}`}>
                      {river.station?.label ? `Gauge: ${river.station.label}` : "Gauge"}
                      {riverReading?.latest_date ? ` · reading from ${shortDate(riverReading.latest_date)}` : ""}
                    </p>
                  )}
                </>
              ) : (
                <p className={`text-[13px] ${INK700}`}>{a.river_note}</p>
              )}
            </Section>
          )}

          {/* 6 Read of the day */}
          {!closed && a.read_text && (
            <Section title="Read of the day">
              <p className={PROSE}>{a.read_text}</p>
            </Section>
          )}
        </div>

        <div>
          {/* 341 Changed for today */}
          {!closed && changedToday.length > 0 && (
            <Section title="Changed for today">
              <div className="flex flex-wrap gap-1.5">
                {changedToday.map((reason, i) => (
                  <span key={i} className={`px-2.5 py-1 rounded-[12px] text-[12px] border ${RULE} bg-[var(--paper-100)] ${INK900}`}>{reason}</span>
                ))}
              </div>
            </Section>
          )}

          {/* 7 Tactical plan */}
          {!closed && plan.length > 0 ? (
            <Section title="Tactical plan">
              <div className="space-y-2">
                {plan.map((row, i) => (
                  <div key={i} className={`${BLOCK} p-3`}>
                    <p className={`text-[13px] font-bold whitespace-pre-line ${INK900}`}>{row.label}</p>
                    {row.expect === "hard" && <p className={`mt-1 text-[12px] ${INK700}`}>A hard day for this: keep at it or try the next row.</p>}
                    {row.expect === "good" && <p className={`mt-1 text-[12px] ${INK700}`}>Conditions suit this today.</p>}
                    <dl className={`mt-2 grid grid-cols-[3.25rem_1fr] gap-x-2 gap-y-1.5 text-[12px] ${INK900}`}>
                      <PlanField label="RIG">{row.rig}</PlanField>
                      <PlanField label="FLIES">{row.flies}</PlanField>
                      <PlanField label="WHERE">{row.where}</PlanField>
                      <PlanField label="WHY">{row.why}</PlanField>
                      {(row.notes?.length ?? 0) > 0 && <PlanField label="NOTE">{row.notes!.join(" · ")}</PlanField>}
                    </dl>
                  </div>
                ))}
              </div>
              {(a.plan_dropped ?? []).map((row, i) => <p key={i} className={`mt-2 text-[12px] ${INK700}`}>Not today: {row.reason}</p>)}
            </Section>
          ) : !closed && (a.plan_message || a.plan_dropped?.length) ? (
            <Section title="Tactical plan">
              {a.plan_message && <p className={PROSE}>{a.plan_message}</p>}
              {(a.plan_dropped ?? []).map((row, i) => <p key={i} className={`mt-2 text-[12px] ${INK700}`}>Not today: {row.reason}</p>)}
            </Section>
          ) : null}

          {/* 8 Top flies */}
          {!closed && flies.length > 0 && (
            <Section title={`Top flies for ${month}`}>
              <div className="space-y-2.5">
                {flies.map((f, i) => (
                  <div key={i} className="flex items-start gap-3" data-advice-fly>
                    <span className="w-7 shrink-0 text-[18px] leading-[1.2] font-bold tabular-nums text-[color:var(--paper-300)]">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-[15px] font-bold leading-tight ${INK900}`}>{f.n}</p>
                      {dressed.get(f.n.toLowerCase()) && <p className={`text-[11px] ${INK700}`}>{dressed.get(f.n.toLowerCase())}</p>}
                      {f.r && (
                        <span
                          data-advice-rating
                          className="inline-block mt-1 px-1.5 py-[2px] rounded-[3px] text-[9px] leading-none font-extrabold tracking-[0.08em] text-white"
                          style={{ background: ratingColour(f.r) }}
                        >
                          {ratingKey(f.r)}
                        </span>
                      )}
                      {typeof f.s === "number" && (
                        <p className={`text-[11px] ${INK500}`}>
                          score {f.s.toFixed(1)}{f.o > 0 ? ` · ${f.o} venue ${f.o === 1 ? "atom" : "atoms"}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className={`text-[11px] italic pt-1 ${INK500}`}>
                <span className="not-italic font-bold" style={{ color: RATING_COLOURS.CANONICAL }}>CANONICAL</span> = master-curated ·{" "}
                <span className="not-italic font-bold" style={{ color: RATING_COLOURS.STRONG }}>STRONG</span> = 10+ videos, recent · MEDIUM = moderate · EMERGING/ANECDOTAL = thin signal.
              </p>
            </Section>
          )}
        </div>
      </div>

      {/* 9 Where to fish today */}
      {!closed && spots.length > 0 && (
        <Section title="Where to fish today">
          <div className="divide-y divide-[color:var(--paper-200)]">
            {spots.map((s, i) => (
              <div key={i} className="flex items-baseline gap-3 py-2 first:pt-0 last:pb-0">
                <span className={`w-5 shrink-0 text-[13px] font-bold tabular-nums ${GILD700}`}>{i + 1}</span>
                <span className={`flex-1 text-[14px] ${INK900}`}>{s.name}</span>
                {s.mentions != null && <span className={`text-[11px] tabular-nums ${INK500}`}>{s.mentions} mentions</span>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 10 Hatches */}
      {!closed && hatches.length > 0 && (
        <Section title={`Hatches in ${month}`}>
          <div className="space-y-2.5">
            {hatches.map((h, i) => (
              <div key={i}>
                <p className="text-[14px]">
                  <span className={`font-bold ${INK900}`}>{h.species}</span>
                  {h.family && <span className={INK500}> · {h.family}</span>}
                </p>
                {h.time_of_day && <p className={`text-[12px] ${INK500}`}>{h.time_of_day}</p>}
                {h.notes && <p className={`text-[12px] italic ${INK500}`}>{h.notes}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 11 Month on this water type */}
      {!closed && a.monthly_narrative && (
        <Section title={`${month} on this water type`}>
          <p className={PROSE}>{a.monthly_narrative}</p>
        </Section>
      )}

      {/* 12 Venue notes */}
      {tips.length > 0 && (
        <Section title="Venue notes">
          <div className="space-y-3">
            {tips.map((t, i) => (
              <div key={i}>
                <p className={`text-[13px] font-bold ${INK900}`}>{t.title}</p>
                <p className={PROSE}>{t.content}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* 13 Shared diaries here */}
      {!closed && a.diary_detail !== undefined && (
        <Section title="Anglers' diaries here">
          <p className={PROSE}>{diary.summary}</p>
          {diary.thin && <p className={PROSE}>{diary.thin}</p>}
          {diary.flies && <p className={PROSE}><span className={INK500}>Flies: </span>{diary.flies}</p>}
          {diary.methods.map((method, i) => <p key={i} className={PROSE}>{method}</p>)}
          {diary.bestHours && <p className={PROSE}>{diary.bestHours}</p>}
          {a.diary_detail?.points_hidden === "objected" && <p className={`text-[11px] ${INK500}`}>{OBJECTION.pointsHidden}</p>}
          {a.diary_detail?.points_hidden !== "objected" && wide && catchPoints.length > 0 && (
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
          <p className={`text-[11px] ${INK500}`}>From anglers who share their diary. No angler or session is shown.</p>
        </Section>
      )}

      {/* 14 Footer */}
      {!closed && footer.length > 0 && (
        <p className={`mt-4 pt-[14px] border-t ${RULE} text-[11px] text-center ${INK500}`}>{footer.join(" · ")}</p>
      )}
    </Shell>
  );
}

function PlanField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className={`pt-[2px] text-[9px] font-extrabold tracking-[0.14em] ${GILD700}`}>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
