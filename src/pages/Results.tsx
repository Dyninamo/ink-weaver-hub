import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ArrowLeft, Fish, MapPin, Wind, Thermometer, Clock,
  TrendingUp, Target, User, BarChart3, Shield, ShoppingBag, Loader2,
  Droplets, Cloud, Waves, Bug, Lightbulb, ListChecks, Eye, BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AdviceV2Response, FishingAdviceResponse, VenueAdviceResponse } from "@/services/adviceService";
import { windMph, orderFliesFromVenueFlies } from "@/services/adviceService";
import VenueForecast from "@/components/VenueForecast";
import FlySelector from "@/components/FlySelector";
import { enrichFliesForSelector } from "@/utils/enrichFlies";
import type { RecommendedFly } from "@/types/flySelector";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { displayVenue } from "@/lib/venueLabel";

export default function Results() {
  const location = useLocation();
  const navigate = useNavigate();
  const [showFlySelector, setShowFlySelector] = useState(false);
  const [selectorFlies, setSelectorFlies] = useState<RecommendedFly[]>([]);
  const [loadingFlies, setLoadingFlies] = useState(false);

  const state = location.state as {
    adviceV2?: AdviceV2Response;
    // 264: get-venue-advice's answer, and the v2 sections that sit beside it (null when that
    // call failed, or on a reopened query, where they are not stored).
    venueAdvice?: VenueAdviceResponse;
    sections?: AdviceV2Response | null;
    advice?: FishingAdviceResponse;
    venue?: string;
    date?: string;
    advice_text?: string;
    prediction?: any;
    weatherData?: any;
    locations?: any[];
    queryId?: string;
    tier?: string;
    season?: string;
    model_info?: any;
  } | null;

  if (!state || (!state.adviceV2 && !state.advice && !state.advice_text && !state.venueAdvice)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-muted-foreground">No advice data</p>
          <Button onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  const isV2 = !!state.adviceV2;
  // 264: with a get-venue-advice answer, the v2 fields below come from the sections call.
  const va = state.venueAdvice ?? null;
  const v2 = va ? (state.sections ?? undefined) : state.adviceV2;
  const v1 = state.advice;

  // Unified accessors — support v2, v1 object, and legacy flat state
  const advice = v2?.advice ?? v1?.advice ?? (state as any).advice_text ?? "";
  const prediction = v2?.prediction ?? v1?.prediction ?? (state as any).prediction;
  const weather = v2?.weather;
  const tactical = v2?.tactical;
  const personal = v2?.personal;
  const confidence = v2?.confidence;
  const season = v2?.season ?? v1?.season ?? (state as any).season ?? "";
  const reportCount = v2?.reportCount ?? v1?.reportCount ?? 0;
  const isArchetype =
    (v2 as any)?.tier === "archetype" ||
    (v2 as any)?.confidence?.tier === "archetype";
  const archetypeWaterType = (v2 as any)?.archetype?.water_type ?? null;

  async function handleOrderFlies() {
    setLoadingFlies(true);
    try {
      // 264: with a get-venue-advice answer the list is the venue's own flies.
      const tacticalFlies = va ? [] : tactical?.flies ?? [];
      const predictionFlies = va ? orderFliesFromVenueFlies(va.venue_flies) : prediction?.flies ?? [];

      if (tacticalFlies.length === 0 && predictionFlies.length === 0) {
        toast.info("No specific fly recommendations available for this advice.");
        return;
      }

      const flies = await enrichFliesForSelector(tacticalFlies, predictionFlies);
      setSelectorFlies(flies);
      setShowFlySelector(true);
    } catch (err) {
      console.error("Failed to enrich flies:", err);
      toast.error("Unable to load fly recommendations. Please try again.");
    } finally {
      setLoadingFlies(false);
    }
  }

  function formatDate(dateStr: string): string {
    try {
      return new Date(dateStr + "T00:00:00").toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  }

  // Render advice markdown with card-friendly styling
  function renderAdvice(text: string) {
    if (!text) return null;
    return (
      <div className="space-y-2">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => (
              <h2 className="text-base font-semibold text-foreground mt-2 mb-2">{children}</h2>
            ),
            h2: ({ children }) => (
              <h3 className="font-semibold text-sm mt-3 mb-1 text-foreground">{children}</h3>
            ),
            h3: ({ children }) => (
              <h4 className="font-semibold text-sm mt-2 mb-1 text-foreground">{children}</h4>
            ),
            p: ({ children }) => (
              <p className="text-sm text-muted-foreground leading-relaxed">{children}</p>
            ),
            strong: ({ children }) => (
              <strong className="font-semibold text-foreground">{children}</strong>
            ),
            ul: ({ children }) => (
              <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">{children}</ul>
            ),
            ol: ({ children }) => (
              <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1">{children}</ol>
            ),
            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
            a: ({ href, children }) => (
              <a href={href} className="underline text-primary" target="_blank" rel="noreferrer">{children}</a>
            ),
          }}
        >
          {text}
        </ReactMarkdown>
      </div>
    );
  }

  // Catch-by-hour chart
  function renderCatchByHour(data: Record<string, number>) {
    const entries = Object.entries(data).sort(([a], [b]) => Number(a) - Number(b));
    if (entries.length === 0) return null;
    const maxVal = Math.max(...entries.map(([, v]) => v));

    return (
      <div className="space-y-1">
        {entries.map(([hour, val]) => (
          <div key={hour} className="flex items-center gap-2 text-xs">
            <span className="w-12 text-right text-muted-foreground font-mono">
              {hour.padStart(2, "0")}:00
            </span>
            <div className="flex-1 h-4 bg-muted/30 rounded overflow-hidden">
              <div
                className="h-full bg-primary/60 rounded"
                style={{ width: `${maxVal > 0 ? (val / maxVal) * 100 : 0}%` }}
              />
            </div>
            <span className="w-8 text-muted-foreground font-mono">
              {val.toFixed(1)}
            </span>
          </div>
        ))}
      </div>
    );
  }

  // Confidence badge
  function ConfidenceBadge({ level }: { level: string }) {
    const colors: Record<string, string> = {
      high: "bg-success/10 text-success border-success/20",
      medium: "bg-accent/10 text-accent border-accent/20",
      low: "bg-destructive/10 text-destructive border-destructive/20",
      none: "bg-muted text-muted-foreground border-border",
      available: "bg-success/10 text-success border-success/20",
      insufficient: "bg-muted text-muted-foreground border-border",
    };
    return (
      <span className={cn(
        "text-[10px] px-1.5 py-0.5 rounded border font-medium uppercase",
        colors[level] || colors.low
      )}>
        {level}
      </span>
    );
  }


  // ── Sections shared by both layouts ──────────────────────────
  const rodAverageCard = prediction?.rod_average && (
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
                Predicted Rod Average
              </p>
              <p className="text-3xl md:text-4xl font-mono font-bold text-primary">
                {typeof prediction.rod_average.predicted === 'number'
                  ? prediction.rod_average.predicted.toFixed(1)
                  : prediction.rod_average.predicted}
              </p>
              {prediction.rod_average.range && (
                <p className="text-xs text-muted-foreground mt-1 flex items-center justify-center gap-2">
                  <span>Range {prediction.rod_average.range[0]}–{prediction.rod_average.range[1]}</span>
                  <ConfidenceBadge level={prediction.rod_average.confidence?.toLowerCase() ?? 'low'} />
                </p>
              )}
              {reportCount > 0 && (
                <p className="text-xs text-muted-foreground mt-1">Based on {reportCount} reports</p>
              )}
            </CardContent>
          </Card>
        );

  const methodsCard = prediction?.methods?.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Target className="h-4 w-4" /> Top Methods
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-1.5">
                    {prediction.methods.slice(0, 6).map((m: any, i: number) => {
                      const val = m.frequency ?? m.score ?? 0;
                      const maxVal = Math.max(...prediction.methods.slice(0, 6).map((x: any) => x.frequency ?? x.score ?? 0));
                      return (
                        <div key={i} className="space-y-0.5">
                          <div className="flex items-center justify-between text-sm">
                            <span>{m.method}</span>
                            <span className="text-xs text-muted-foreground font-mono">{val.toFixed ? val.toFixed(1) : val}</span>
                          </div>
                          <div className="h-1.5 bg-muted/30 rounded overflow-hidden">
                            <div className="h-full bg-primary/50 rounded" style={{ width: `${maxVal > 0 ? (val / maxVal) * 100 : 0}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );

  const diaryNetworkCard = tactical && tactical.session_count > 0 && (
          <Card className="border-primary/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" /> Diary Network Intelligence
                <span className="ml-auto text-[10px] text-muted-foreground font-normal">
                  {tactical.session_count} sessions · {tactical.period_count} periods
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 space-y-4">
              {/* Techniques from diary */}
              {tactical.techniques.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1.5">
                    Effective Techniques
                  </p>
                  <div className="space-y-1.5">
                    {tactical.techniques.slice(0, 5).map((t, i) => (
                      <div key={i} className="flex items-center justify-between text-sm">
                        <span>{t.technique}</span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {t.weighted_catches.toFixed(1)} catches · {t.weighted_minutes}min
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Flies from diary */}
              {tactical.flies.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1.5">
                    Productive Flies
                  </p>
                  <div className="space-y-1.5">
                    {tactical.flies.slice(0, 5).map((f, i) => (
                      <div key={i} className="flex items-center justify-between text-sm">
                        <span>{f.fly}</span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {f.weighted_catches.toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Spots from diary */}
              {tactical.spots.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1.5">
                    Best Producing Spots
                  </p>
                  <div className="space-y-1.5">
                    {tactical.spots.slice(0, 5).map((s, i) => (
                      <div key={i} className="flex items-center justify-between text-sm">
                        <span>{s.spot}</span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {s.weighted_catches.toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Catch by hour */}
              {Object.keys(tactical.catch_by_hour).length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Peak Catch Times
                  </p>
                  {renderCatchByHour(tactical.catch_by_hour)}
                </div>
              )}
            </CardContent>
          </Card>
        );

  const personalCard = personal && (
          <Card className={personal.has_personal ? "border-success/20" : ""}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <User className="h-4 w-4 text-success" /> Your Performance
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {personal.has_personal ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xl font-mono font-bold">{personal.total_sessions}</p>
                      <p className="text-[10px] text-muted-foreground">Sessions</p>
                    </div>
                    <div>
                      <p className="text-xl font-mono font-bold">{personal.catch_rate?.toFixed(1)}</p>
                      <p className="text-[10px] text-muted-foreground">Fish/session</p>
                    </div>
                    <div>
                      <p className={cn(
                        "text-xl font-mono font-bold",
                        (personal.general_ability ?? 1) > 1.1 ? "text-success"
                          : (personal.general_ability ?? 1) < 0.9 ? "text-destructive" : ""
                      )}>
                        {personal.general_ability?.toFixed(2) ?? "—"}
                      </p>
                      <p className="text-[10px] text-muted-foreground">Ability</p>
                    </div>
                  </div>

                  {personal.technique_stats && Object.keys(personal.technique_stats).length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1.5">
                        Your Technique Effectiveness
                      </p>
                      <div className="space-y-1.5">
                        {Object.entries(personal.technique_stats)
                          .slice(0, 5)
                          .map(([style, stats]: [string, any]) => (
                            <div key={style} className="flex items-center justify-between text-sm">
                              <span>{style}</span>
                              <span className="text-xs text-muted-foreground font-mono">
                                eff: {stats.effectiveness?.toFixed(2) ?? "?"} · {stats.catches ?? 0} fish
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {personal.message || "Log 3+ sessions at this venue to unlock personalised advice."}
                </p>
              )}
            </CardContent>
          </Card>
        );

  const confidenceCard = confidence && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Shield className="h-4 w-4" /> Data Confidence
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Report data ({reportCount} reports)</span>
                  <ConfidenceBadge level={confidence.report_data} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Diary data ({v2?.sessionCount ?? 0} sessions)
                  </span>
                  <ConfidenceBadge level={confidence.tactical_data} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Personal data</span>
                  <ConfidenceBadge level={confidence.personal_data} />
                </div>
              </div>
            </CardContent>
          </Card>
        );

  // ── Pre-264 sections (v2 / v1 / text-only) ───────────────────
  const legacyWeatherBar = weather && (
          <div className="flex flex-wrap items-center gap-3 text-xs px-3 py-2 rounded-md bg-muted/50">
            <span className="flex items-center gap-1">
              <Thermometer className="h-3.5 w-3.5" /> {weather.temp}°C
            </span>
            <span className="flex items-center gap-1">
              <Wind className="h-3.5 w-3.5" /> {weather.wind_speed}mph {weather.wind_dir}
            </span>
            {weather.conditions && (
              <span className="text-muted-foreground">{weather.conditions}</span>
            )}
            {weather.is_historical && (
              <span className="ml-auto text-[10px] text-accent font-medium">Estimate</span>
            )}
          </div>
        );

  const legacyAdviceCard = (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Fish className="h-4 w-4" /> Fishing Advice
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {renderAdvice(advice)}
          </CardContent>
        </Card>
  );

  const legacyFliesCard = prediction?.flies?.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Fish className="h-4 w-4" /> Top Flies
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-1.5">
                    {prediction.flies.slice(0, 6).map((f: any, i: number) => {
                      const val = f.frequency ?? f.score ?? 0;
                      const maxVal = Math.max(...prediction.flies.slice(0, 6).map((x: any) => x.frequency ?? x.score ?? 0));
                      return (
                        <div key={i} className="space-y-0.5">
                          <div className="flex items-center justify-between text-sm">
                            <span>{f.fly}</span>
                            <span className="text-xs text-muted-foreground font-mono">{val.toFixed ? val.toFixed(1) : val}</span>
                          </div>
                          <div className="h-1.5 bg-muted/30 rounded overflow-hidden">
                            <div className="h-full bg-secondary/60 rounded" style={{ width: `${maxVal > 0 ? (val / maxVal) * 100 : 0}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );

  const legacySpotsCard = prediction?.spots?.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <MapPin className="h-4 w-4" /> Best Spots
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-1.5">
                    {prediction.spots.slice(0, 6).map((s: any, i: number) => {
                      const val = s.frequency ?? s.score ?? 0;
                      const maxVal = Math.max(...prediction.spots.slice(0, 6).map((x: any) => x.frequency ?? x.score ?? 0));
                      return (
                        <div key={i} className="space-y-0.5">
                          <div className="flex items-center justify-between text-sm">
                            <span>{s.spot}</span>
                            <span className="text-xs text-muted-foreground font-mono">{val.toFixed ? val.toFixed(1) : val}</span>
                          </div>
                          <div className="h-1.5 bg-muted/30 rounded overflow-hidden">
                            <div className="h-full bg-accent/60 rounded" style={{ width: `${maxVal > 0 ? (val / maxVal) * 100 : 0}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );

  // ── 264: sections from get-venue-advice ──────────────────────
  const vw = va?.weather ?? null;
  const vaWind = windMph(vw?.wind_mean_ms);
  const vaWindFrom = vw?.engine_bands?.wind_dir_sector ?? null;
  const proseParagraphs = (va?.prose ?? "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  const river = va?.river_conditions ?? null;
  const riverReading = river?.level ?? river?.flow ?? null;
  const shortDate = (d?: string | null) => {
    if (!d) return "";
    const t = new Date(d.length === 10 ? d + "T00:00:00" : d);
    return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  };

  // 284
  const dd = va?.diary_detail ?? null;
  const pr = va?.personal_record ?? null;
  const vaMonth = va?.date
    ? new Date(va.date + "T12:00:00").toLocaleDateString("en-GB", { month: "long" })
    : "this month";
  const notRecorded = (v: string) => (v === "not_recorded" ? "not recorded" : v);
  const hoursText = (h: { from: number; to: number }) => `${h.from}:00–${h.to + 1}:00`;
  const nSessions = (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`;

  const venueAdviceLayout = va && (
    <>
      {/* Weather bar, or the note when there is no forecast */}
      {va.forecast_available === false || !vw ? (
        va.forecast_note ? (
          <div className="text-xs px-3 py-2 rounded-md bg-muted/50 text-muted-foreground">{va.forecast_note}</div>
        ) : null
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs px-3 py-2 rounded-md bg-muted/50">
          {vw.temp_avg_c != null && (
            <span className="flex items-center gap-1">
              <Thermometer className="h-3.5 w-3.5" /> {vw.temp_avg_c}°C
            </span>
          )}
          {vaWind != null && (
            <span className="flex items-center gap-1">
              <Wind className="h-3.5 w-3.5" /> {vaWind} mph{vaWindFrom ? ` from ${vaWindFrom}` : ""}
            </span>
          )}
          {vw.precip_mm != null && (
            <span className="flex items-center gap-1">
              <Droplets className="h-3.5 w-3.5" /> {vw.precip_mm} mm
            </span>
          )}
          {vw.cloud_cover_pct != null && (
            <span className="flex items-center gap-1">
              <Cloud className="h-3.5 w-3.5" /> {Math.round(vw.cloud_cover_pct)}%
            </span>
          )}
          {vw.water_temp_c != null && (
            <span className="flex items-center gap-1 text-accent font-medium">
              <Waves className="h-3.5 w-3.5" /> Water ~{vw.water_temp_c} °C (estimate)
            </span>
          )}
        </div>
      )}
      {/* 310: MET Norway's credit under its forecast, and the days ahead */}
      {va.weather_credit && vw && va.forecast_available !== false && (
        <p className="text-[11px] text-muted-foreground px-1 -mt-2">{va.weather_credit}</p>
      )}
      {va.venue?.venue_id && <VenueForecast venueId={va.venue.venue_id} />}

      {/* Advice text */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Fish className="h-4 w-4" /> Fishing Advice
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {proseParagraphs.length > 0 ? (
            proseParagraphs.map((t, i) => (
              <p key={i} className="text-sm text-muted-foreground leading-relaxed">{t}</p>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              {va.prose_note || "Advice text unavailable right now."}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Read of the day */}
      {va.read_text && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Eye className="h-4 w-4" /> Read of the Day
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-sm text-muted-foreground leading-relaxed">{va.read_text}</p>
          </CardContent>
        </Card>
      )}

      {/* Tactical plan */}
      {/* 309: a closed day or an empty plan says why; the fishery's rules sit with the plan */}
      {(va.tactical_plan?.length ?? 0) === 0 && va.plan_message && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ListChecks className="h-4 w-4" /> Tactical Plan
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-1">
            <p className="text-sm font-medium text-foreground">{va.plan_message}</p>
            {va.rules_line && <p className="text-xs text-muted-foreground">Fishery rules: {va.rules_line}</p>}
          </CardContent>
        </Card>
      )}
      {(va.tactical_plan?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ListChecks className="h-4 w-4" /> Tactical Plan
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {va.rules_line && <p className="text-xs text-muted-foreground">Fishery rules: {va.rules_line}</p>}
            {va.tactical_plan!.map((row, i) => (
              <div key={i} className="rounded-md border border-border p-3 space-y-1.5">
                <p className="text-sm font-semibold text-foreground whitespace-pre-line">{row.label}</p>
                <dl className="grid grid-cols-[3.5rem_1fr] gap-x-2 gap-y-1 text-sm">
                  <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Rig</dt>
                  <dd>{row.rig}</dd>
                  <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Flies</dt>
                  <dd>{row.flies}</dd>
                  <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Where</dt>
                  <dd>{row.where}</dd>
                  <dt className="text-xs text-muted-foreground uppercase tracking-wider pt-0.5">Why</dt>
                  <dd className="text-muted-foreground">{row.why}</dd>
                </dl>
                {(row.notes?.length ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground">{row.notes!.join(" · ")}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* From the v2 sections call, exactly as before */}
      {rodAverageCard}
      {methodsCard}
      {diaryNetworkCard}
      {personalCard}
      {confidenceCard}

      {/* Top flies: the venue's own */}
      {(va.venue_flies?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Fish className="h-4 w-4" /> Top Flies
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-1.5">
              {va.venue_flies!.slice(0, 12).map((f, i) => (
                <div key={i} className="flex items-center justify-between gap-3 text-sm">
                  <span>{f.n}</span>
                  {f.r && (
                    <span className="text-[10px] text-muted-foreground font-mono uppercase">{f.r}</span>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 284: what shared diaries show here */}
      {dd && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <BookOpen className="h-4 w-4" /> From anglers' diaries
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {dd.n_catches > 0
                ? `${dd.n_catches} fish from ${nSessions(dd.n_sessions)} logged here in ${vaMonth}`
                : `No diary catches here in ${vaMonth} yet; ${dd.points?.length ?? 0} across the year`}
            </p>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {(dd.month_flies?.length ?? 0) > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Flies</p>
                <p className="text-sm">{dd.month_flies.map((f) => `${f.fly} · ${f.n}`).join(", ")}</p>
              </div>
            )}
            {(dd.depth_retrieve?.length ?? 0) > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Depth and retrieve</p>
                <div className="space-y-1">
                  {dd.depth_retrieve.slice(0, 3).map((r, i) => (
                    <p key={i} className="text-sm">
                      {[r.depth_zone, r.retrieve, r.line_type].map(notRecorded).join(" · ")} — {r.n_catches} fish
                    </p>
                  ))}
                </div>
              </div>
            )}
            {dd.best_hours && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Time of day</p>
                <p className="text-sm">Most fish {hoursText(dd.best_hours)}</p>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              From anglers who share their diary. No angler or session is shown.
            </p>
          </CardContent>
        </Card>
      )}

      {/* 284: the angler's own record here */}
      {pr && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <User className="h-4 w-4" /> Your record here
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {nSessions(pr.n_sessions)}, {pr.n_catches} fish here ({nSessions(pr.n_sessions_month)} in {vaMonth})
            </p>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {pr.contrast && (
              <p className="text-sm px-3 py-2 rounded-md bg-primary/10 text-foreground">{pr.contrast}</p>
            )}
            {(pr.flies?.length ?? 0) > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Your top flies</p>
                <p className="text-sm">{pr.flies.map((f) => `${f.fly} · ${f.n}`).join(", ")}</p>
              </div>
            )}
            {(pr.depths?.length ?? 0) > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Your depths</p>
                <p className="text-sm">{pr.depths.map((d) => `${d.depth_zone} · ${d.n}`).join(", ")}</p>
              </div>
            )}
            {pr.best_hours && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Your best hours</p>
                <p className="text-sm">Most fish {hoursText(pr.best_hours)}</p>
              </div>
            )}
            {(pr.blended_flies?.length ?? 0) > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase text-muted-foreground mb-1">Best bets for you</p>
                <p className="text-sm">{pr.blended_flies.map((f) => f.fly).join(", ")}</p>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Only you see this.</p>
          </CardContent>
        </Card>
      )}

      {/* Best spots */}
      {(va.top_spots?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <MapPin className="h-4 w-4" /> Best Spots
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-1.5">
              {va.top_spots!.map((s, i) => (
                <div key={i} className="flex items-center justify-between gap-3 text-sm">
                  <span>{s.name}</span>
                  {s.mentions != null && (
                    <span className="text-xs text-muted-foreground font-mono">{s.mentions} mentions</span>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Hatches this month */}
      {((va.monthly_hatches?.length ?? 0) > 0 || va.monthly_narrative) && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Bug className="h-4 w-4" /> Hatches This Month
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {va.monthly_narrative && (
              <p className="text-sm text-muted-foreground leading-relaxed">{va.monthly_narrative}</p>
            )}
            {(va.monthly_hatches ?? []).map((h, i) => (
              <div key={i} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {h.species}
                  {h.family && <span className="text-muted-foreground"> · {h.family}</span>}
                </span>
                {h.time_of_day && (
                  <span className="text-xs text-muted-foreground font-mono">{h.time_of_day}</span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* River */}
      {(river || va.river_note) && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> River
              {river?.state_label && (
                <span className="ml-auto text-[10px] text-muted-foreground font-normal">{river.state_label}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {river ? (
              <>
                <div className="space-y-1 text-sm">
                  {river.level?.latest != null && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Level</span>
                      <span className="font-mono">
                        {Number(river.level.latest).toFixed(2)} {river.level.unit ?? "m"}
                        {river.level.trend ? ` · ${river.level.trend}` : ""}
                      </span>
                    </div>
                  )}
                  {river.flow?.latest != null && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Flow</span>
                      <span className="font-mono">
                        {Number(river.flow.latest).toFixed(2)} {river.flow.unit ?? "m³/s"}
                        {river.flow.trend ? ` · ${river.flow.trend}` : ""}
                      </span>
                    </div>
                  )}
                  {river.projected_trend && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Trend for the day</span>
                      <span className="font-mono">{river.projected_trend}</span>
                    </div>
                  )}
                </div>
                {river.advice && (
                  <p className="text-sm text-muted-foreground leading-relaxed">{river.advice}</p>
                )}
                {(river.station?.label || riverReading?.latest_date) && (
                  <p className="text-xs text-muted-foreground">
                    {river.station?.label ? `Gauge: ${river.station.label}` : "Gauge"}
                    {riverReading?.latest_date ? ` · reading from ${shortDate(riverReading.latest_date)}` : ""}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{va.river_note}</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Venue notes */}
      {(va.venue_tips?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Lightbulb className="h-4 w-4" /> Venue Notes
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            {va.venue_tips!.map((t, i) => (
              <div key={i}>
                <p className="text-sm font-semibold text-foreground">{t.title}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{t.content}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {va.slice_built_at && (
        <p className="text-xs text-muted-foreground text-center">Data as of {shortDate(va.slice_built_at)}</p>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-[480px] mx-auto p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/dashboard")}
            className="min-h-[44px] min-w-[44px]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-semibold truncate">{displayVenue(state.venue)}</h1>
            <p className="text-sm text-muted-foreground">
              {state.date ? (state.date.includes('-') ? formatDate(state.date) : state.date) : ""}{season ? ` · ${season}` : ""}
            </p>
          </div>
        </div>


        {/* Archetype-tier (generic guidance) badge */}
        {isArchetype && (
          <div className="rounded-md border border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 px-3 py-2">
            <p className="text-xs font-medium text-amber-900 dark:text-amber-100">
              Generic guidance
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
              No data for this venue — recommendations are archetype-level for{" "}
              <strong>{archetypeWaterType ?? "this water type"}</strong>.
              Pick a real venue for personalised advice.
            </p>
          </div>
        )}

        {va ? (
          venueAdviceLayout
        ) : (
          <>
            {/* Weather bar */}
            {legacyWeatherBar}
            {rodAverageCard}
            {legacyAdviceCard}
            {methodsCard}
            {legacyFliesCard}
            {legacySpotsCard}
            {diaryNetworkCard}
            {personalCard}
            {confidenceCard}
          </>
        )}


        {/* Order Flies — hidden for archetype-tier (generic, not actionable) */}
        {!isArchetype ? (
          <div className="text-center space-y-2">
            <Button
              onClick={handleOrderFlies}
              disabled={loadingFlies}
              className="min-h-[44px] px-8 text-base"
              size="lg"
            >
              {loadingFlies ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Loading flies...
                </>
              ) : (
                <>
                  <ShoppingBag className="h-4 w-4 mr-2" /> Order Flies
                </>
              )}
            </Button>
            <p className="text-xs text-muted-foreground">
              {(va ? (va.venue_flies?.length ?? 0) > 0 : (tactical?.flies?.length ?? 0) > 0 || (prediction?.flies?.length ?? 0) > 0)
                ? "Based on session and report data for this venue"
                : "Log sessions to unlock personalised fly picks"}
            </p>
          </div>
        ) : (
          <div className="text-center">
            <button
              type="button"
              onClick={handleOrderFlies}
              disabled={loadingFlies}
              className="text-sm text-primary hover:underline disabled:opacity-50"
            >
              {loadingFlies ? "Loading flies…" : "View suggested flies"}
            </button>
          </div>
        )}

        {/* Back / New Query button */}
        <Button
          variant="outline"
          className="w-full min-h-[44px]"
          onClick={() => navigate("/dashboard")}
        >
          <ArrowLeft className="h-4 w-4 mr-2" /> New Query
        </Button>

        {/* Fly Selector Modal */}
        {showFlySelector && selectorFlies.length > 0 && (
          <FlySelector
            flies={selectorFlies}
            venueName={state.venue ?? ""}
            tripDate={state.date ?? ""}
            onClose={() => setShowFlySelector(false)}
          />
        )}
      </div>
    </div>
  );
}
