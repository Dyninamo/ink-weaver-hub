// 312: the advice screen (docs/ADVICE_SCREEN_SPEC.md). A question names a venue and a day;
// the card comes from get-venue-advice and the written answer from ask-ghillie, asked together.
import { useGhillieConsent } from "@/hooks/useGhillieConsent";
import GhillieConsentDialog from "@/components/advice/GhillieConsentDialog";
import { getAccess, setAccess, type GhillieAccess } from "@/lib/ghillieAccess";
import { GHILLIE_CONSENT } from "@/lib/legal";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Sparkles, Send, Trash2, Clock, MapPin, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import AdviceCard, { GhillieSays, type GhillieAnswer } from "@/components/advice/AdviceCard";
import { dateNoteFor, inAdviceWindow } from "@/components/advice/adviceText";
import VenueForecast from "@/components/VenueForecast";
import { parseAdviceDate } from "@/lib/shared/advice_date";
import { resolveAdviceVenue, type AdviceVenue } from "@/lib/adviceVenue";
import type { VenueAdviceResponse } from "@/services/adviceService";

interface UserQueryRow {
  query_id: string;
  question: string;
  confidence: string | null;
  venue_id: string | null;
  venue_name: string | null;
  created_at: string;
}

const SUGGESTIONS = [
  "Best fly for my home water this evening?",
  "What should I fish tomorrow morning?",
  "Where should I start on Saturday?",
];

const SOURCE_NOTE = { question: "named in your question", picker: "picked above", home: "your home venue" } as const;

async function errorText(err: unknown, fallback: string): Promise<string> {
  try {
    const body = await (err as any)?.context?.json?.();
    if (body && typeof body.error === "string") return body.error;
  } catch { /* the body was not JSON */ }
  return fallback;
}

export default function Queries() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const asked = (params.get("q") ?? "").trim();
  const pickedId = params.get("venue");

  const consent = useGhillieConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [draft, setDraft] = useState("");
  const [askNo, setAskNo] = useState(0);
  const [chosenAccess, setChosenAccess] = useState<{ key: string; access: GhillieAccess } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [venueFilter, setVenueFilter] = useState("");

  const homeId: string | null = (profile as any)?.home_venue_id ?? null;
  const greeting = `Tight lines, ${profile?.display_name?.split(" ")[0] ?? "angler"}.`;

  // The listed venues: read once, used to find a venue named in the question and by the picker.
  const venuesQ = useQuery({
    queryKey: ["advice-venues"],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<AdviceVenue[]> => {
      const { data, error } = await supabase
        .from("venues_new")
        .select("venue_id, name, county, aliases")
        .eq("lifecycle", "active")
        .order("name")
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as AdviceVenue[];
    },
  });
  const venues = venuesQ.data ?? [];
  const venuesReady = !venuesQ.isLoading;
  const byId = (id: string | null): AdviceVenue | null =>
    id ? venues.find((v) => v.venue_id === id) ?? { venue_id: id, name: "" } : null;
  const picked = byId(pickedId);
  const home = byId(homeId);

  const resolved = useMemo(
    () => (asked && venuesReady ? resolveAdviceVenue(asked, venues, { picked, home }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asked, venuesReady, venues, pickedId, homeId],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => parseAdviceDate(asked), [asked, askNo]);
  const inWindow = inAdviceWindow(parsed.daysAhead);
  const venueId = resolved?.venue.venue_id ?? null;
  const ready = asked.length >= 3 && venuesReady && inWindow;

  const adviceQ = useQuery({
    queryKey: ["advice-card", venueId, parsed.iso, askNo],
    enabled: ready && !!venueId,
    retry: false,
    staleTime: Infinity,
    queryFn: async (): Promise<VenueAdviceResponse> => {
      // No prose: the written answer on this screen is the Ghillie's.
      const { data, error } = await supabase.functions.invoke("get-venue-advice", {
        body: { venue_id: venueId, date: parsed.iso, include_prose: false },
      });
      if (error) throw new Error(await errorText(error, "The advice could not be loaded right now."));
      return data as VenueAdviceResponse;
    },
  });

  useEffect(() => { if (ready && consent.ready && !consent.agreed && !declined) setConsentOpen(true); }, [ready, consent.ready, consent.agreed, declined]);

  const access = chosenAccess?.key === `${venueId}|${parsed.iso}` ? chosenAccess.access : getAccess(venueId, parsed.iso);
  const ghillieQ = useQuery({
    queryKey: ["ask-ghillie", asked, venueId, parsed.iso, askNo, access],
    enabled: ready && consent.agreed,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("ask-ghillie", {
        body: { question: asked, surface: "queries_tab", venue_id: venueId, date: parsed.iso, ...(access ? { access } : {}) },
      });
      if (error) throw new Error(await errorText(error, "The Ghillie could not be reached."));
      if (!data || data.model === "fallback" || typeof data.narrative !== "string") throw new Error("no answer");
      return data as { narrative: string; chips?: GhillieAnswer["chips"]; confidence?: string; needs_access?: boolean };
    },
  });

  const recentQ = useQuery({
    queryKey: ["recent-ghillie-questions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<UserQueryRow[]> => {
      const { data, error } = await supabase
        .from("user_queries")
        .select("query_id, question, confidence, venue_id, venue_name, created_at")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as UserQueryRow[];
    },
  });
  const recent = recentQ.data ?? [];

  // A new answer is a new row in the recent list.
  useEffect(() => {
    if (ghillieQ.dataUpdatedAt) queryClient.invalidateQueries({ queryKey: ["recent-ghillie-questions"] });
  }, [ghillieQ.dataUpdatedAt, queryClient]);

  const ghillie: GhillieAnswer | null = !ready || !consent.agreed
    ? null
    : ghillieQ.isError
    ? { status: "failed" }
    : ghillieQ.data
    ? { status: "ok", narrative: ghillieQ.data.narrative, chips: ghillieQ.data.chips ?? [], confidence: ghillieQ.data.confidence ?? null, needs_access: ghillieQ.data.needs_access === true, onAccess: venueId ? chooseAccess : undefined }
    : { status: "loading" };

  function chooseAccess(choice: GhillieAccess) {
    if (!venueId) return;
    setAccess(venueId, parsed.iso, choice);
    setChosenAccess({ key: `${venueId}|${parsed.iso}`, access: choice });
  }

  function ask(text: string, venue?: string | null) {
    const q = text.trim().slice(0, 500);
    if (q.length < 3) {
      toast.error("Type a longer question");
      return;
    }
    const next = new URLSearchParams(params);
    next.set("q", q);
    if (venue !== undefined) {
      if (venue) next.set("venue", venue);
      else next.delete("venue");
    }
    setParams(next);
    setDeclined(false);
    setAskNo((n) => n + 1); // asked again, even when the words are the same
    setDraft("");
    setPickerOpen(false);
  }

  function pickVenue(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set("venue", id);
    else next.delete("venue");
    setParams(next, { replace: true });
    setPickerOpen(false);
    setVenueFilter("");
  }

  async function deleteQuery(id: string) {
    const { error } = await supabase.from("user_queries").delete().eq("query_id", id);
    if (error) {
      toast.error("Couldn't delete");
      return;
    }
    toast.success("Deleted");
    queryClient.invalidateQueries({ queryKey: ["recent-ghillie-questions"] });
  }

  const filter = venueFilter.trim().toLowerCase();
  const pickerMatches = filter.length >= 2 ? venues.filter((v) => v.name.toLowerCase().includes(filter)).slice(0, 8) : [];
  const pickerVenue = picked ?? home;
  const pickerLabel = pickerVenue
    ? `${pickerVenue.name || "Your venue"}${picked ? "" : " (home)"}`
    : "No venue chosen";

  const advice = adviceQ.data ?? null;
  const county = advice?.venue?.venue_id ? venues.find((v) => v.venue_id === advice.venue!.venue_id)?.county ?? null : null;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-[480px] lg:max-w-5xl mx-auto p-4 space-y-4 pb-12">
        <div className="max-w-[480px] space-y-4">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <p className="text-xl font-semibold tracking-tight">Ask the Ghillie</p>
          </div>

          <p className="text-sm text-muted-foreground italic">{greeting}</p>

          {/* Venue picker: used when the question names no venue */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm">
              <MapPin className="h-4 w-4 text-primary shrink-0" />
              <span className="min-w-0 truncate">{pickerLabel}</span>
              <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={() => setPickerOpen((o) => !o)}>
                {pickerOpen ? "Close" : "Change venue"}
              </Button>
              {picked && (
                <Button variant="ghost" size="icon" className="shrink-0" onClick={() => pickVenue(null)} aria-label="Clear picked venue">
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {pickerOpen && (
              <div className="space-y-1.5">
                <Input
                  value={venueFilter}
                  onChange={(e) => setVenueFilter(e.target.value)}
                  placeholder="Search venues…"
                  aria-label="Search venues"
                  autoFocus
                />
                {pickerMatches.map((v) => (
                  <button
                    key={v.venue_id}
                    type="button"
                    onClick={() => pickVenue(v.venue_id)}
                    className="w-full text-left text-sm rounded-lg border border-border bg-card hover:bg-muted/40 px-3 py-2 transition-colors"
                  >
                    {v.name}
                    {v.county && <span className="text-muted-foreground"> · {v.county}</span>}
                  </button>
                ))}
                {filter.length >= 2 && pickerMatches.length === 0 && (
                  <p className="text-xs text-muted-foreground">No listed venue matches.</p>
                )}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">A venue named in your question is used first.</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Sparkles className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-primary" />
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, 500))}
                placeholder="What flies for Grafham on Saturday?"
                aria-label="Your question"
                className="pl-9"
              />
            </div>
            <Button type="submit" disabled={draft.trim().length < 3} aria-label="Send question">
              <Send className="h-4 w-4" />
            </Button>
          </form>

          {!asked && (
            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Try one of these</p>
              <div className="flex flex-col gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="text-left text-sm rounded-lg border border-border bg-card hover:bg-muted/40 px-3 py-2 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {asked && (
            <p className="text-sm">
              <span className="text-muted-foreground">You asked: </span>
              <span className="italic">"{asked}"</span>
            </p>
          )}
        </div>

        <GhillieConsentDialog open={consentOpen} onDecline={() => { setConsentOpen(false); setDeclined(true); }} onAgree={async () => { if (await consent.agree()) setConsentOpen(false); }} />
        {ready && consent.ready && !consent.agreed && <p className="text-sm text-muted-foreground">{GHILLIE_CONSENT.off} <Button size="sm" variant="outline" onClick={() => setConsentOpen(true)}>{GHILLIE_CONSENT.offButton}</Button></p>}
        {/* The answer */}
        {asked && !inWindow && (
          <Card>
            <CardContent className="p-4 text-sm">
              Advice covers yesterday to 16 days ahead, and your question reads as {parsed.label || parsed.iso}. Ask about a nearer day.
            </CardContent>
          </Card>
        )}

        {ready && venueId && resolved && (
          <>
            {adviceQ.isLoading && (
              <Card>
                <CardContent className="p-4 space-y-2" aria-live="polite">
                  <p className="text-sm font-semibold">{resolved.venue.name || "Your venue"}</p>
                  <div className="h-2 w-1/3 bg-muted animate-pulse rounded" />
                  <div className="h-2 w-2/3 bg-muted animate-pulse rounded" />
                  <p className="text-xs text-muted-foreground pt-1">Building the card…</p>
                </CardContent>
              </Card>
            )}
            {adviceQ.isError && (
              <>
                <Card>
                  <CardContent className="p-4 space-y-1">
                    <p className="text-sm font-semibold">{resolved.venue.name || "Your venue"}</p>
                    <p className="text-sm text-muted-foreground">{(adviceQ.error as Error).message}</p>
                  </CardContent>
                </Card>
                {ghillie && <GhillieSays ghillie={ghillie} />}
              </>
            )}
            {advice && (
              <AdviceCard
                advice={advice}
                ghillie={ghillie}
                county={county}
                dateNote={`${dateNoteFor(parsed)} Venue ${SOURCE_NOTE[resolved.source]}.`}
                forecast={advice.venue?.venue_id ? <VenueForecast venueId={advice.venue.venue_id} /> : undefined}
              />
            )}
          </>
        )}

        {/* No venue anywhere: the written answer alone */}
        {ready && !venueId && ghillie && (
          <div className="max-w-[480px] space-y-3">
            <p className="text-xs text-muted-foreground">
              {dateNoteFor(parsed)} No venue in your question and none picked, so this is general advice. Pick a venue above for the full card.
            </p>
            <GhillieSays ghillie={ghillie} />
          </div>
        )}

        {/* Recent questions: tapping one asks it again */}
        {recent.length > 0 && (
          <div className="max-w-[480px] space-y-2 pt-2">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Recent questions</p>
            <div className="space-y-1.5">
              {recent.map((r) => (
                <div key={r.query_id} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    onClick={() => ask(r.question, pickedId ?? r.venue_id ?? null)}
                    className="flex-1 min-w-0 text-left rounded-lg border border-border bg-card hover:bg-muted/40 px-3 py-2 transition-colors"
                  >
                    <p className="text-sm font-medium line-clamp-2">{r.question}</p>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-1">
                      <Clock className="h-3 w-3" />
                      {timeAgo(r.created_at)}
                      {r.venue_name && (
                        <>
                          <span>·</span>
                          <span className="truncate">{r.venue_name}</span>
                        </>
                      )}
                    </p>
                  </button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="icon" className="h-auto text-destructive shrink-0" aria-label="Delete question">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this question?</AlertDialogTitle>
                        <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => deleteQuery(r.query_id)}>Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
