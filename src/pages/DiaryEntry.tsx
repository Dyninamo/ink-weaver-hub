// TODO: inline event editing (tap event → field picker in-row). Deferred — Round 4 polish.
import { useState, useEffect, useCallback, useRef } from "react";
import { compareEventTime, formatEventTime } from "@/lib/eventTime";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useActiveSession } from "@/contexts/ActiveSessionContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ArrowLeft, Fish, Circle, RefreshCw, Star, MapPin,
  Thermometer, Wind, Trash2, Share2, Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
// Active-session phases now live in ActiveSessionShell (prompt 143). Active-only
// modal state, handlers, and FAB JSX have been stripped (prompt 147 §2).
import ActiveSessionShell from "@/components/diary/ActiveSessionShell";
import ShareSessionDialog from "@/components/social/ShareSessionDialog";
import NotableFishDialog from "@/components/social/NotableFishDialog";
import { supabase } from "@/integrations/supabase/client";
import {
  getSession,
  getSessionEvents,
  getCurrentSetup,
  getSessionTrail,
  deleteSession,
  deleteEvent,
  calculateSessionStats,
  triggerSessionSummary,
  formatFliesOnCast,
  type FishingSession,
  type SessionEvent,
  type CurrentSetup,
  type WeatherSnapshot,
  type TrailPoint,
} from "@/services/diaryService";
import CatchEditForm from "@/components/diary/CatchEditForm";
import SessionTrailMap from "@/components/diary/SessionTrailMap";
import { logEvent } from "@/services/eventLogger";
import { useEditSyncWarning } from "@/components/diary/EditSyncWarning";
import { Plus, Pencil } from "lucide-react";
import { displayNote } from "@/lib/displayNote";

type ViewTab = "timeline" | "map" | "fish" | "stats";
const VIEW_TABS: ViewTab[] = ["timeline", "map", "fish", "stats"];

// Prompt 249 — a catch on an interior dropper has rig_position NULL and
// dropper_position 'd1'..'d4'; show that as "dropper 1".."dropper 4".
function positionLabel(event: { rig_position?: string | null }): string | null {
  if (event.rig_position) return event.rig_position;
  const dropper = (event as { dropper_position?: string | null }).dropper_position;
  const m = typeof dropper === "string" ? /^d([1-4])$/.exec(dropper) : null;
  return m ? `dropper ${m[1]}` : null;
}

export default function DiaryEntry() {
  const { id } = useParams<{ id: string }>();
  const { user, profile } = useAuth();
  const { refresh: refreshActiveSession } = useActiveSession();
  const navigate = useNavigate();

  const [session, setSession] = useState<FishingSession | null>(null);
  const [events, setEvents] = useState<SessionEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ViewTab>("timeline");

  // Current setup state (tracked locally)
  const [currentSetup, setCurrentSetup] = useState<CurrentSetup>({
    style: null, rig: null, line_type: null, retrieve: null,
    flies_on_cast: null, spot: null, depth_zone: null,
    dropper_count: null,
  });

  // Carry-forward state — only the active shell consumes lastSpecies; kept here
  // because it's derived from completed events too (cheap).
  const [lastSpecies, setLastSpecies] = useState<string | null>(null);

  // Active-only modal state, online tracking, latestWeather, end-session flow,
  // outreach state, justEnded — all stripped (prompt 147 §2). Active sessions
  // bail to ActiveSessionShell before any of that JSX renders.

  const [activeRodIndex, setActiveRodIndex] = useState<number>(0);
  const [latestWeather, setLatestWeather] = useState<WeatherSnapshot | null>(null);
  const [isOnline] = useState<boolean>(true);

  // Expanded events
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const profileId = (profile as any)?.profile_id ?? null;
  const [notableOpen, setNotableOpen] = useState(false);
  const [notablePrefill, setNotablePrefill] = useState<string | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);
  // 283: where the map centres when the session has no trail and no placed event.
  const [venuePosition, setVenuePosition] = useState<{ lat: number; lon: number } | null>(null);
  const currentIdRef = useRef<string | undefined>(id);
  currentIdRef.current = id;

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loadError, setLoadError] = useState<"not_found" | "bad_id" | "other" | null>(null);

  // Prompt 218 — GPS trail (for derived catch placement) + edit dialog state.
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"add" | "edit">("add");
  const [editorInitial, setEditorInitial] = useState<SessionEvent | undefined>(undefined);
  // 282: a failed trail read is shown as such, never as "no GPS track".
  const [trailError, setTrailError] = useState(false);
  // 282: a catch added from the trail map starts at the tapped time.
  const [editorTimeMs, setEditorTimeMs] = useState<number | undefined>(undefined);

  const loadTrail = useCallback(async (sessionId: string): Promise<void> => {
    try {
      const t = await getSessionTrail(sessionId);
      setTrail(t);
      setTrailError(false);
    } catch (err: any) {
      setTrail([]);
      setTrailError(true);
      logEvent("error", { context: "trail_read", message: err?.message ?? String(err) }, sessionId);
    }
  }, []);

  // Load session + events
  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [s, e] = await Promise.all([
        getSession(id),
        getSessionEvents(id),
        loadTrail(id),
      ]);
      setSession(s);
      // Keep events ordered by event_time (prompt 218 — back-dated catches must
      // not sort to the end).
      setEvents(
        [...e].sort(compareEventTime)
      );
      // Resolve venue_id from venues_new
      // 283: by venue_id when the session has one, else by name; the position feeds the map.
      if (s.venue_id || s.venue_name) {
        const q = supabase.from('venues_new').select('venue_id, latitude:latitude::float8, longitude:longitude::float8');
        const { data: venue } = await (s.venue_id ? q.eq('venue_id', s.venue_id) : q.ilike('name', s.venue_name))
          .limit(1)
          .maybeSingle();
        if (venue) {
          setVenueId(venue.venue_id);
          setVenuePosition(
            venue.latitude != null && venue.longitude != null
              ? { lat: Number(venue.latitude), lon: Number(venue.longitude) }
              : null,
          );
        }
      }

      // 281: the active rod's set-up from its events over its starting row.
      const setup = await getCurrentSetup(id, activeRodIndex, e);
      setCurrentSetup(setup);

      // Derive carry-forward lastSpecies from the most recent catch event.
      const lastCatch = [...e].reverse().find((ev) => ev.event_type === "catch");
      if (lastCatch) {
        setLastSpecies(lastCatch.species);
      }
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (err?.code === "PGRST116" || /406|no rows|not found/i.test(msg)) {
        setLoadError("not_found");
      } else if (/invalid input syntax for type uuid/i.test(msg) || err?.code === "22P02") {
        setLoadError("bad_id");
      } else {
        setLoadError("other");
        console.error(err);
        toast.error("Failed to load session");
      }
    } finally {
      setLoading(false);
    }
  }, [id, activeRodIndex, loadTrail]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // profileId derived from AuthContext profile (deduped) — see prompt 179 §3.


  const stats = calculateSessionStats(events);
  const isActive = session?.is_active === true;

  // 272: every change to a saved session goes through this warning first.
  const { guard: guardEdit, dialog: editSyncDialog } = useEditSyncWarning({
    userId: user?.id,
    sessionId: id,
    isActive,
  });

  // Weather polling moved to ActiveSessionShell (prompt 147 §2).


  // Active-only handlers (catch/blank/change saved, implicit-change, end-session
  // confirm + syncing complete + outreach check, weather polling) all moved to
  // ActiveSessionShell. DiaryEntry is now completed-view only after the early
  // `if (isActive) return <ActiveSessionShell />` bail above. (prompt 147 §2)

  function handleDeleteSession() {
    if (!id) return;
    if (profile?.confirm_delete_enabled === false) {
      void doDelete();
    } else {
      setDeleteConfirmOpen(true);
    }
  }

  async function doDelete() {
    if (!id) return;
    setDeleting(true);
    // Soft-undo: snapshot the session id, navigate immediately, defer the
    // actual DELETE by 8s. Tapping Undo cancels the timer and returns the
    // user to the timeline (the row is still in the DB, never went away).
    const sessionId = id;
    // 268: captured now, because the page has moved on by the time the delete runs.
    const sessionLabel = `${session?.venue_name ?? "diary"} session of ${session?.session_date ? formatDate(session.session_date) : "unknown date"}`;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        await deleteSession(sessionId);
      } catch (err: any) {
        // 268: a failed delete stays on screen until dismissed.
        toast.error(`Couldn't delete the ${sessionLabel}: ${err?.message || "unknown error"}`, { duration: Infinity });
      }
    }, 8000);
    setDeleting(false);
    setDeleteConfirmOpen(false);
    navigate("/diary");
    toast("Session deleted.", {
      duration: 8000,
      action: {
        label: "UNDO",
        onClick: () => {
          cancelled = true;
          window.clearTimeout(timer);
          toast.success("Restored.");
          navigate(`/diary/${sessionId}`);
        },
      },
    });
  }

  // ---- Catch add/edit/delete (prompt 218) ----
  function openAddCatch(atMs?: number) {
    setEditorTimeMs(atMs);
    setEditorMode("add");
    setEditorInitial(undefined);
    setEditorOpen(true);
  }
  function openEditCatch(ev: SessionEvent) {
    setEditorMode("edit");
    setEditorInitial(ev);
    setEditorOpen(true);
  }
  // 282: an event moved on the map — the timeline re-sorts and the summary follows.
  function handleEventMoved() {
    void refreshTotals("event");
  }
  // 283: the stored summary follows every committed change to a finished session's events.
  async function refreshTotals(what: "catch" | "event", sessionId: string | undefined = id) {
    if (!sessionId) return;
    const ok = await triggerSessionSummary(sessionId);
    if (!ok) {
      toast.error(`Your ${what} is saved, but the session totals didn't update`, {
        duration: 15000,
        action: { label: "Retry", onClick: () => void refreshTotals(what, sessionId) },
      });
    }
    // Only when this page still shows that session (a delete can finish after leaving it).
    if (currentIdRef.current === sessionId) void loadData();
  }
  function showInTimeline(eventId: string) {
    setTab("timeline");
    setExpandedEvent(eventId);
    window.setTimeout(() => {
      document.getElementById(`event-${eventId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  }
  function summariseEvent(ev: SessionEvent): string {
    if (ev.event_type === "catch") {
      return [ev.species, ev.weight_display, ev.fly_pattern && `· ${ev.fly_pattern}${ev.fly_size ? ` #${ev.fly_size}` : ""}`]
        .filter(Boolean).join(" ");
    }
    if (ev.event_type === "blank") return ["Blank", ev.blank_confidence && `[${ev.blank_confidence}]`].filter(Boolean).join(" ");
    if (ev.event_type === "change") return formatChangeTo(ev.change_to);
    if (ev.event_type === "got_away") {
      return ["Lost", ev.got_away_stage && `· ${ev.got_away_stage.replace(/_/g, " ")}`, ev.fly_pattern && `· ${ev.fly_pattern}`]
        .filter(Boolean).join(" ");
    }
    return ev.event_type;
  }
  function handleEditorSaved() {
    setEditorOpen(false);
    void refreshTotals("catch");
  }
  async function handleDeleteCatch(ev: SessionEvent) {
    // Soft-undo: keep the row visible until the timer elapses (mirrors
    // deleteSession's pattern). On undo, we never actually delete.
    const evId = ev.id;
    const sessionId = id;
    const evCopy = { ...ev };
    setEvents((curr) => curr.filter((x) => x.id !== evId));
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        await deleteEvent(evId);
        // 283: only now — the undo window has passed and the delete went through.
        void refreshTotals("catch", sessionId);
      } catch (err: any) {
        toast.error(err?.message || "Failed to delete catch");
        // Re-insert + sort
        setEvents((curr) =>
          [...curr, evCopy].sort(
            compareEventTime,
          )
        );
      }
    }, 6000);
    toast("Catch deleted.", {
      duration: 6000,
      action: {
        label: "UNDO",
        onClick: () => {
          cancelled = true;
          window.clearTimeout(timer);
          setEvents((curr) =>
            [...curr, evCopy].sort(
              compareEventTime,
            )
          );
          toast.success("Restored.");
        },
      },
    });
  }

  function humaniseKey(k: string): string {
    return k.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').toLowerCase().trim()
            .replace(/^./, c => c.toUpperCase());
  }

  function formatChangeTo(change_to: any): string {
    if (!change_to || typeof change_to !== 'object') return 'Setup change';
    if (change_to.fly_pattern || change_to.fly) {
      const pattern = change_to.fly_pattern ?? (typeof change_to.fly === 'string' ? change_to.fly : change_to.fly?.pattern);
      const size = change_to.fly_size ?? change_to.size ?? change_to.fly?.size;
      const pos = change_to.position;
      return [pos && `${pos}:`, pattern, size && `#${size}`].filter(Boolean).join(' ') || 'Setup change';
    }
    if (change_to.leader) return `Leader: ${change_to.leader}`;
    if (change_to.venue) return `Venue: ${change_to.venue}`;
    const KNOWN_KEYS = ['style', 'rig', 'line_type', 'line', 'retrieve', 'spot', 'depth_zone', 'lineProfile', 'rodWeight', 'flyCount', 'droppers'];
    const parts: string[] = [];
    for (const k of KNOWN_KEYS) {
      const v = change_to[k];
      if (v == null) continue;
      if (typeof v === 'object') continue;
      parts.push(`${humaniseKey(k)}: ${v}`);
    }
    return parts.length ? parts.join(' · ') : 'Setup change';
  }

  // 274: no time when the event has none (passport returns rarely record one).
  const formatTime = formatEventTime;

  function formatDate(dateStr: string): string {
    return new Date(dateStr + "T00:00:00").toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function formatDuration(mins: number | null): string {
    if (!mins) return "—";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m > 0 ? `${m}m` : ""}`.trim();
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading session...</p>
      </div>
    );
  }
  if (!session) {
    const headline =
      loadError === "not_found" ? "Session not found" :
      loadError === "bad_id"    ? "Invalid session link" :
                                  "Couldn't load session";
    const body =
      loadError === "not_found" ? "This session doesn't exist or has been deleted." :
      loadError === "bad_id"    ? "The link doesn't look right." :
                                  "Please try again — if it keeps failing, check your connection.";
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="max-w-sm text-center space-y-3">
          <h1 className="text-xl font-medium">{headline}</h1>
          <p className="text-sm text-muted-foreground">{body}</p>
          <Button onClick={() => navigate("/diary")}>Back to diary</Button>
        </div>
      </div>
    );
  }

  // Active session: hand off to ActiveSessionShell which owns phase routing,
  // EndPill persistence, and end-session ceremony (prompt 143).
  if (isActive) {
    return (
      <ActiveSessionShell
        session={session}
        events={events}
        currentSetup={currentSetup}
        setCurrentSetup={setCurrentSetup}
        latestWeather={latestWeather}
        setLatestWeather={setLatestWeather}
        lastSpecies={lastSpecies}
        reloadData={loadData}
        activeRodIndex={activeRodIndex}
        setActiveRodIndex={setActiveRodIndex}
        venueId={venueId}
        isOnline={isOnline}
      />
    );
  }

  const bgClass = "bg-background";
  const mutedClass = "text-muted-foreground";

  // Display weather (completed view only)
  const displayWeather = {
    temp: session.weather_temp,
    windText: session.weather_wind_speed
      ? `${session.weather_wind_speed}mph ${session.weather_wind_dir || ""}`
      : null,
    conditions: session.weather_conditions,
    isLive: false,
  };

  return (
    <div className={cn("min-h-screen pb-32", bgClass)}>
      <>
      <div className="max-w-[420px] mx-auto p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/diary")}
            className={isActive ? "text-shell-active-muted-fg hover:text-shell-active-fg" : ""}
            aria-label="Back to diary"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-lg font-semibold font-diary">{session.venue_name}</h1>
            <p className={cn("text-sm", mutedClass)}>
              {formatDate(session.session_date)}
              {session.fishing_type && ` · ${session.fishing_type}`}
              {isActive && (
                <span className="ml-2 inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-diary-catch animate-pulse" />
                  <span className="text-xs text-diary-catch">Live</span>
                </span>
              )}
            </p>
          </div>
          {/* Notable Fish + Share buttons removed — social features not yet finalised (prompt 186). */}
        </div>

        {/* Weather bar */}
        {(displayWeather.temp != null || displayWeather.windText) && (
          <div className={cn(
            "flex items-center gap-4 text-xs px-3 py-2 rounded-md",
            isActive ? "bg-shell-active-surface" : "bg-muted/50"
          )}>
            {displayWeather.temp != null && (
              <span className="flex items-center gap-1">
                <Thermometer className="h-3.5 w-3.5" /> {displayWeather.temp}°C
              </span>
            )}
            {displayWeather.windText && (
              <span className="flex items-center gap-1">
                <Wind className="h-3.5 w-3.5" /> {displayWeather.windText}
              </span>
            )}
            {displayWeather.conditions && (
              <span>{displayWeather.conditions}</span>
            )}
            {displayWeather.isLive && (
              <span className="ml-auto text-[10px] text-diary-catch/60">Live</span>
            )}
          </div>
        )}

        {/* Current setup banner (active only) */}
        {isActive && currentSetup.style && (
          <div className="bg-shell-active-surface rounded-md p-3 text-xs space-y-1">
            <p className="text-shell-active-muted-fg/85 uppercase tracking-wider text-[10px] mb-1">Current Setup</p>
            <p>{[currentSetup.style, currentSetup.rig].filter(Boolean).join(" · ")}</p>
            <p className="text-shell-active-muted-fg">
              {[currentSetup.line_type, currentSetup.retrieve, currentSetup.spot].filter(Boolean).join(" · ")}
            </p>
          </div>
        )}

        {/* Stats row */}
        <div className={cn(
          "grid grid-cols-4 gap-2 text-center",
          isActive ? "bg-shell-active-surface rounded-md p-3" : "bg-muted/30 rounded-md p-3"
        )}>
          <div>
            <p className="text-xl font-mono font-bold text-diary-catch">{stats.totalFish}</p>
            <p className={cn("text-xs", mutedClass)}>Fish</p>
          </div>
          <div>
            <p className={cn("text-xl font-mono font-bold", mutedClass)}>{stats.totalBlanks}</p>
            <p className={cn("text-xs", mutedClass)}>Blanks</p>
          </div>
          <div>
            <p className="text-xl font-mono font-bold text-diary-change">{stats.totalChanges}</p>
            <p className={cn("text-xs", mutedClass)}>Changes</p>
          </div>
          <div>
            <p className="text-xl font-mono font-bold">
              {formatDuration(session.duration_minutes)}
            </p>
            <p className={cn("text-xs", mutedClass)}>Duration</p>
          </div>
        </div>

        {/* Rig block — paper-100 band with current setup (completed sessions only) */}
        {!isActive && (currentSetup.style || currentSetup.line_type || currentSetup.rig) && (
          <div
            className="rounded-md p-3 space-y-1.5 border-l-4"
            style={{
              background: "var(--paper-100, hsl(var(--muted) / 0.4))",
              borderLeftColor: "var(--ink-300, hsl(var(--border)))",
            }}
          >
            <p className="text-[10px] uppercase tracking-[0.16em] font-bold text-muted-foreground">
              Rod 1
            </p>
            <p className="text-sm font-medium font-diary leading-snug">
              {[currentSetup.style, currentSetup.rig, currentSetup.line_type]
                .filter(Boolean)
                .join(" · ") || "Setup not recorded"}
            </p>
            {currentSetup.flies_on_cast && (
              <p className="text-xs text-muted-foreground italic leading-relaxed">
                {formatFliesOnCast(currentSetup.flies_on_cast)}
              </p>
            )}
            {(currentSetup.retrieve || currentSetup.spot || currentSetup.depth_zone) && (
              <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground/80 font-medium">
                {[currentSetup.retrieve, currentSetup.spot, currentSetup.depth_zone]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
        )}

        {/* Satisfaction (completed only) */}
        {!isActive && session.satisfaction_score && (
          <div className="flex items-center gap-2 justify-center">
            {Array.from({ length: 5 }, (_, i) => (
              <Star
                key={i}
                className={cn(
                  "h-5 w-5",
                  i < session.satisfaction_score!
                    ? "text-yellow-500 fill-yellow-500"
                    : "text-muted"
                )}
              />
            ))}
          </div>
        )}


        {/* Tab bar */}
        <div className="flex gap-1">
          {VIEW_TABS.map((t) => (
            <Button
              key={t}
              variant={tab === t ? "default" : "ghost"}
              size="sm"
              className={cn(
                "flex-1 capitalize min-h-[40px]",
                isActive && tab !== t && "text-shell-active-muted-fg"
              )}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>

        {/* Tab content */}
        {tab === "timeline" && (
          <div className="space-y-2">
            {!isActive && (
              <div className="flex items-center justify-between gap-2">
                {trailError ? (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-2">
                    Couldn't load the GPS track
                    <Button size="sm" variant="outline" className="h-7" onClick={() => id && void loadTrail(id)}>
                      Retry
                    </Button>
                  </p>
                ) : (
                <p className="text-[11px] text-muted-foreground">
                  GPS track: {trail.length} {trail.length === 1 ? "point" : "points"}
                  {trail.length > 0 && (
                    <>
                      {" · "}
                      {events.filter((e) => e.event_type === "catch" && e.latitude != null).length}
                      /{events.filter((e) => e.event_type === "catch").length} catches located
                    </>
                  )}
                </p>
                )}
                <Button size="sm" variant="outline" onClick={() => void guardEdit(() => openAddCatch())}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add catch
                </Button>
              </div>
            )}
            {events.length === 0 ? (
              <div className="text-center py-8">
                <p className={mutedClass}>No events yet</p>
                {isActive && (
                  <p className={cn("text-xs mt-1", mutedClass)}>
                    Use the buttons below to log catches, blanks, or changes
                  </p>
                )}
              </div>
            ) : (
              events.map((event) => (
                <div
                  key={event.id}
                  id={`event-${event.id}`}
                  className={cn(
                    "rounded-md p-3 text-sm cursor-pointer transition-colors",
                    isActive ? "bg-shell-active-surface hover:bg-shell-active-surface-hover" : "bg-muted/30 hover:bg-muted/50",
                    event.event_type === "catch" && "border-l-4 border-l-diary-catch",
                    event.event_type === "blank" && "border-l-4 border-l-diary-blank",
                    event.event_type === "change" && "border-l-4 border-l-diary-change",
                    event.event_type === "got_away" && "border-l-4 border-l-diary-lost",
                  )}
                  onClick={() => setExpandedEvent(
                    expandedEvent === event.id ? null : event.id
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn("text-xs font-mono shrink-0", mutedClass)}>
                      {formatTime(event.event_time)}
                    </span>

                    {event.event_type === "catch" && (
                      <>
                        <Fish className="h-4 w-4 text-diary-catch shrink-0" />
                        <span className="font-medium">
                          {event.species} {event.weight_display}
                        </span>
                        {event.fly_pattern && (
                          <span className={cn("text-xs truncate", mutedClass)}>
                            · {event.fly_pattern} #{event.fly_size}
                          </span>
                        )}
                        {event.is_best_fish && (
                          <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500 shrink-0" />
                        )}
                      </>
                    )}

                    {event.event_type === "blank" && (
                      <>
                        <Circle className="h-4 w-4 text-diary-blank shrink-0" />
                        <span>Blank</span>
                        {event.blank_confidence && (
                          <span className={cn("text-xs", mutedClass)}>
                            [{event.blank_confidence}]
                          </span>
                        )}
                      </>
                    )}

                    {event.event_type === "change" && (
                      <>
                        <RefreshCw className="h-4 w-4 text-diary-change shrink-0" />
                        <span className="truncate">{formatChangeTo(event.change_to)}</span>
                      </>
                    )}

                    {event.event_type === "got_away" && (
                      <>
                        <Fish className="h-4 w-4 text-diary-lost shrink-0" style={{ opacity: 0.6 }} />
                        <span className="font-medium">Lost</span>
                        {event.got_away_stage && (
                          <span className={cn("text-xs", mutedClass)}>
                            · {event.got_away_stage.replace(/_/g, " ")}
                          </span>
                        )}
                        {event.fly_pattern && (
                          <span className={cn("text-xs truncate", mutedClass)}>
                            · {event.fly_pattern}{event.fly_size ? ` #${event.fly_size}` : ""}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Expanded detail */}
                  {expandedEvent === event.id && (
                    <div className={cn("mt-2 pt-2 border-t text-xs space-y-1", isActive ? "border-shell-active-border" : "border-border")}>
                      {event.style && <p>Style: {event.style}</p>}
                      {event.rig && <p>Rig: {event.rig}</p>}
                      {event.line_type && <p>Line: {event.line_type}</p>}
                      {event.retrieve && <p>Retrieve: {event.retrieve}</p>}
                      {event.spot && <p><MapPin className="h-3 w-3 inline" /> {event.spot}</p>}
                      {event.depth_zone && <p>Depth: {event.depth_zone}</p>}
                      {positionLabel(event) && <p>Position: {positionLabel(event)}</p>}
                      {event.blank_reason && <p>Reason: {event.blank_reason}</p>}
                      {event.change_reason && <p>Reason: {event.change_reason}</p>}
                      {(() => {
                        const noteText = displayNote(event.notes);
                        return noteText ? (
                          <div
                            className="mt-2 px-3 py-2 rounded-sm border-l-2 italic text-[13px] leading-relaxed text-foreground/80"
                            style={{
                              background: "var(--paper-100, hsl(var(--muted) / 0.5))",
                              borderLeftColor: "var(--ink-300, hsl(var(--border)))",
                            }}
                          >
                            “{noteText}”
                          </div>
                        ) : null;
                      })()}
                      {/* Catch edit/delete — prompt 218. Only catches, only on
                          completed sessions (live logging stays in CatchFlow). */}
                      {!isActive && event.event_type === "catch" && (
                        <div className="flex gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
                          <Button size="sm" variant="outline" onClick={() => void guardEdit(() => openEditCatch(event))}>
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void guardEdit(() => void handleDeleteCatch(event))}>
                            <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "map" && id && (
          <SessionTrailMap
            sessionId={id}
            trail={trail}
            events={events}
            trailError={trailError}
            fallbackCentre={
              (session as any).latitude != null && (session as any).longitude != null
                ? { lat: Number((session as any).latitude), lon: Number((session as any).longitude) }
                : venuePosition
            }
            onRetryTrail={() => void loadTrail(id)}
            onShowInTimeline={showInTimeline}
            guardEdit={guardEdit}
            onMoved={handleEventMoved}
            onAddCatchAt={(ms) => openAddCatch(ms)}
            summarise={summariseEvent}
          />
        )}

        {tab === "fish" && (
          <div className="space-y-3">
            {events.filter((e) => e.event_type === "catch").length === 0 ? (
              <p className={cn("text-center py-8 text-sm", mutedClass)}>No fish caught yet</p>
            ) : (
              events
                .filter((e) => e.event_type === "catch")
                .map((event) => (
                  <Card key={event.id} className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <Fish className="h-4 w-4 text-diary-catch" />
                            <span className="font-medium">{event.species}</span>
                            <span className="font-mono font-bold">{event.weight_display}</span>
                            {event.is_best_fish && (
                              <Star className="h-4 w-4 text-yellow-500 fill-yellow-500" />
                            )}
                          </div>
                          <p className={cn("text-xs mt-1", mutedClass)}>
                            {event.fly_pattern} #{event.fly_size}
                          </p>
                          <p className={cn("text-xs", mutedClass)}>
                            {[positionLabel(event), event.retrieve, event.line_type]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <p className={cn("text-xs", mutedClass)}>
                            {[event.spot, formatTime(event.event_time)].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        {/* Per-fish Trophy button removed — social features not yet finalised (prompt 186). */}
                      </div>
                    </CardContent>
                  </Card>
                ))
            )}
          </div>
        )}

        {tab === "stats" && (
          <div className="space-y-4">
            {/* Species breakdown */}
            {Object.keys(stats.species).length > 0 && (
              <Card className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                <CardContent className="p-4">
                  <p className={cn("text-xs uppercase tracking-wider mb-2", mutedClass)}>Species</p>
                  {Object.entries(stats.species).map(([species, count]) => (
                    <div key={species} className="flex justify-between text-sm">
                      <span>{species}</span>
                      <span className="font-mono">{count}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Flies breakdown */}
            {Object.keys(stats.flies).length > 0 && (
              <Card className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                <CardContent className="p-4">
                  <p className={cn("text-xs uppercase tracking-wider mb-2", mutedClass)}>Flies</p>
                  {Object.entries(stats.flies)
                    .sort(([, a], [, b]) => b - a)
                    .map(([fly, count]) => (
                      <div key={fly} className="flex justify-between text-sm">
                        <span className="truncate mr-2">{fly}</span>
                        <span className="font-mono shrink-0">{count}</span>
                      </div>
                    ))}
                </CardContent>
              </Card>
            )}

            {/* Methods breakdown */}
            {Object.keys(stats.styles).length > 0 && (
              <Card className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                <CardContent className="p-4">
                  <p className={cn("text-xs uppercase tracking-wider mb-2", mutedClass)}>Methods</p>
                  {Object.entries(stats.styles)
                    .sort(([, a], [, b]) => b - a)
                    .map(([style, count]) => (
                      <div key={style} className="flex justify-between text-sm">
                        <span>{style}</span>
                        <span className="font-mono">{count}</span>
                      </div>
                    ))}
                </CardContent>
              </Card>
            )}

            {/* Session notes */}
            {session.notes && (
              <Card className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                <CardContent className="p-4">
                  <p className={cn("text-xs uppercase tracking-wider mb-2", mutedClass)}>Notes</p>
                  <p className="text-sm whitespace-pre-wrap">{session.notes}</p>
                </CardContent>
              </Card>
            )}

            {/* Plan */}
            {session.plan && (
              <Card className={isActive ? "bg-shell-active-surface border-shell-active-border" : ""}>
                <CardContent className="p-4">
                  <p className={cn("text-xs uppercase tracking-wider mb-2", mutedClass)}>Plan</p>
                  <p className="text-sm">{session.plan}</p>
                </CardContent>
              </Card>
            )}

          </div>
        )}

        {/* Delete button — visible on every tab of a completed session.
            Active sessions use ActiveSessionShell's End-session flow instead. */}
        {!isActive && (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive w-full mt-4"
            onClick={() => void guardEdit(handleDeleteSession)}
          >
            <Trash2 className="h-4 w-4 mr-2" /> Delete Session
          </Button>
        )}

        {/* End Session button + FAB removed (active session uses ActiveSessionShell). */}
      </div>

      </>

      {/* Modals for catch / blank / lost / change / rod / end-session are now
          mounted by ActiveSessionShell (prompt 143). VenueOutreachDialog is
          mounted by the shell too. The remaining dialogs below are completed-
          view only (Share, NotableFish, Delete). */}

      {/* Share Session Dialog */}
      {profileId && session && (
        <ShareSessionDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          sessionId={id!}
          venueName={session.venue_name}
          sessionDate={session.session_date}
          venueId={venueId}
          events={events}
          weatherTemp={session.weather_temp}
          weatherWind={session.weather_wind_speed ? `${session.weather_wind_speed}mph ${session.weather_wind_dir || ""}` : null}
          weatherConditions={session.weather_conditions}
          method={session.fishing_type}
          profileId={profileId}
        />
      )}

      {/* Notable Fish Dialog */}
      {user && session && (
        <NotableFishDialog
          open={notableOpen}
          onOpenChange={setNotableOpen}
          sessionId={id!}
          userId={user.id}
          venueId={venueId}
          venueName={session.venue_name}
          prefillSpecies={notablePrefill}
        />
      )}

      {/* VenueOutreachDialog now mounted inside ActiveSessionShell (prompt 143). */}

      {/* Delete-session confirm dialog (rust-accented) */}
      <Dialog open={deleteConfirmOpen} onOpenChange={(o) => !deleting && setDeleteConfirmOpen(o)}>
        <DialogContent className="max-w-[380px]">
          <DialogHeader>
            <DialogTitle
              className="font-diary"
              style={{ color: "var(--rust-700, hsl(var(--destructive)))" }}
            >
              Delete this session?
            </DialogTitle>
            <DialogDescription className="sr-only">
              Permanently delete this fishing session and its events
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground leading-relaxed">
              <span className="font-medium text-foreground">
                {session?.venue_name} · {formatDate(session?.session_date ?? "")}
              </span>
              <br />
              {stats.totalFish > 0 ? `${stats.totalFish} fish` : "No fish"}
              {stats.totalBlanks > 0 ? ` · ${stats.totalBlanks} blank${stats.totalBlanks !== 1 ? "s" : ""}` : ""}
              {events.length > 0 ? ` · ${events.length} event${events.length !== 1 ? "s" : ""}` : ""}
            </p>
            <p className="text-xs uppercase tracking-[0.14em] font-semibold text-muted-foreground">
              Cannot be undone.
            </p>
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                className="flex-1 min-h-[44px]"
                onClick={() => setDeleteConfirmOpen(false)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="flex-1 min-h-[44px]"
                onClick={doDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </Button>
            </div>
            <button
              type="button"
              className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground transition-colors block mx-auto pt-1"
              onClick={() => {
                setDeleteConfirmOpen(false);
                navigate("/settings");
              }}
            >
              Turn off in Settings ›
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {editSyncDialog}

      {/* Catch add/edit dialog — prompt 218 */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editorMode === "add" ? "Add catch" : "Edit catch"}</DialogTitle>
            <DialogDescription className="sr-only">
              {editorMode === "add" ? "Add a catch to this session" : "Edit catch details"}
            </DialogDescription>
          </DialogHeader>
          {session && (
            <CatchEditForm
              mode={editorMode}
              initial={editorInitial}
              session={session}
              trail={trail}
              initialTimeMs={editorTimeMs}
              onSaved={handleEditorSaved}
              onCancel={() => setEditorOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
