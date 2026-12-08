// Prompt 282 — the session's GPS trail on a map: event pins, moving an event along
// the trail (or off it), and adding a catch by tapping the trail.
// Imperative Leaflet on a div ref, as FishingMap.tsx does.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { updateEvent, type SessionEvent, type TrailPoint } from "@/services/diaryService";
import { deriveFixFromTrail } from "@/lib/deriveFix";
import { findTrailVisits, snapRadiusForZoom, type TrailVisit } from "@/lib/trailVisits";
import { formatEventTime } from "@/lib/eventTime";
import { logEvent } from "@/services/eventLogger";

const TYPE_LABEL: Record<string, string> = {
  catch: "Catch",
  got_away: "Lost",
  blank: "Blank",
  change: "Change",
};

function pinColour(type: string): string {
  switch (type) {
    case "catch": return "hsl(var(--diary-catch))";
    case "got_away": return "hsl(var(--diary-lost))";
    case "blank": return "hsl(var(--diary-blank))";
    case "change": return "hsl(var(--diary-change))";
    default: return "hsl(var(--muted-foreground))";
  }
}

function pinIcon(colour: string, opts: { manual?: boolean; selected?: boolean; moving?: boolean } = {}) {
  const size = opts.moving ? 30 : opts.selected ? 26 : 20;
  const border = opts.manual ? "2px dashed #1f2937" : "3px solid #ffffff";
  const ring = opts.moving
    ? "0 0 0 4px hsl(var(--primary) / 0.35), 0 2px 8px rgba(0,0,0,0.4)"
    : "0 1px 6px rgba(0,0,0,0.35)";
  return L.divIcon({
    className: "session-trail-pin",
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${colour};border:${border};box-shadow:${ring};box-sizing:border-box;"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function fmtClock(ms: number | null): string {
  return ms == null ? "no time" : formatEventTime(new Date(ms).toISOString());
}

function hasPosition(e: SessionEvent): boolean {
  return e.latitude != null && e.longitude != null
    && Number.isFinite(Number(e.latitude)) && Number.isFinite(Number(e.longitude));
}

function defaultSummary(e: SessionEvent): string {
  if (e.event_type === "catch") {
    return [e.species, e.weight_display, e.fly_pattern && `· ${e.fly_pattern}`].filter(Boolean).join(" ");
  }
  if (e.event_type === "got_away") return ["Lost", e.fly_pattern && `· ${e.fly_pattern}`].filter(Boolean).join(" ");
  if (e.event_type === "blank") return "Blank";
  if (e.event_type === "change") return "Set-up change";
  return e.event_type;
}

interface MoveState {
  event: SessionEvent;
  wasMs: number | null;
  timeMs: number | null;
  lat: number | null;
  lon: number | null;
  acc: number | null;
  offTrail: boolean;
}

interface Props {
  sessionId: string;
  trail: TrailPoint[];
  events: SessionEvent[];
  /** An active session: no Move, no adding. */
  readOnly?: boolean;
  trailError?: boolean;
  /** 283: with no trail and no placed event, the map centres here (session, else venue). */
  fallbackCentre?: { lat: number; lon: number } | null;
  onRetryTrail?: () => void;
  onShowInTimeline?: (eventId: string) => void;
  /** 272: every edit goes through the edit warning. */
  guardEdit?: (fn: () => void) => void | Promise<void>;
  /** After a move is saved: reload the events and recompute the summary. */
  onMoved?: () => void;
  /** Open the catch form in add mode at this time. */
  onAddCatchAt?: (timeMs: number) => void;
  summarise?: (e: SessionEvent) => string;
}

export default function SessionTrailMap({
  sessionId, trail, events, readOnly = false, trailError = false, fallbackCentre = null, onRetryTrail,
  onShowInTimeline, guardEdit, onMoved, onAddCatchAt, summarise = defaultSummary,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const staticLayerRef = useRef<L.LayerGroup | null>(null);
  const moveMarkerRef = useRef<L.Marker | null>(null);
  const fittedRef = useRef<string>("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [move, setMove] = useState<MoveState | null>(null);
  const [moveMessage, setMoveMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ kind: "move" | "add"; visits: TrailVisit[] } | null>(null);
  const [addAt, setAddAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // The trail in time order, and its first and last moment.
  const sorted = useMemo(
    () => trail
      .filter((p) => Number.isFinite(Date.parse(p.timestamp)))
      .slice()
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)),
    [trail],
  );
  const hasTrail = sorted.length > 0;
  const tMin = hasTrail ? Date.parse(sorted[0].timestamp) : 0;
  const tMax = hasTrail ? Date.parse(sorted[sorted.length - 1].timestamp) : 0;

  const located = useMemo(() => events.filter(hasPosition), [events]);
  const unlocated = useMemo(() => events.filter((e) => !hasPosition(e)), [events]);
  const selected = selectedId ? events.find((e) => e.id === selectedId) ?? null : null;
  const canEdit = !readOnly && hasTrail;
  // 283: without a trail an event can still be placed or moved by hand.
  const canMove = !readOnly;
  const centreLat = fallbackCentre?.lat ?? null;
  const centreLon = fallbackCentre?.lon ?? null;
  const nothingToShow = !hasTrail && located.length === 0 && centreLat == null;

  const radiusNow = useCallback((): number => {
    const map = mapRef.current;
    if (!map) return 20;
    const b = map.getBounds();
    return snapRadiusForZoom(b.getNorth() - b.getSouth());
  }, []);

  // ---- Move mode ----
  const setMoveTime = useCallback((ms: number) => {
    const clamped = Math.min(Math.max(ms, tMin), tMax);
    const fix = deriveFixFromTrail(sorted, new Date(clamped).toISOString());
    setMoveMessage(null);
    setChoices(null);
    setMove((m) => (m ? { ...m, timeMs: clamped, lat: fix.latitude, lon: fix.longitude, acc: fix.accuracy } : m));
  }, [sorted, tMin, tMax]);

  function startMove(event: SessionEvent, mode: "trail" | "manual" = "trail") {
    const wasMs = event.event_time ? Date.parse(event.event_time) : null;
    setSelectedId(null);
    setAddAt(null);
    setChoices(null);
    setMoveMessage(null);
    if (mode === "manual" || !hasTrail) {
      // By hand: the time stays; an event with no position gets its pin from a tap.
      const placed = hasPosition(event);
      setMove({
        event, wasMs, timeMs: wasMs, offTrail: true, acc: null,
        lat: placed ? Number(event.latitude) : null, lon: placed ? Number(event.longitude) : null,
      });
    } else if (hasPosition(event)) {
      setMove({
        event, wasMs, timeMs: wasMs, offTrail: false,
        lat: Number(event.latitude), lon: Number(event.longitude), acc: event.gps_accuracy ?? null,
      });
    } else {
      // "Place on trail": no starting pin; the slider starts at the event's time.
      const start = Math.min(Math.max(wasMs ?? tMin, tMin), tMax);
      const fix = deriveFixFromTrail(sorted, new Date(start).toISOString());
      setMove({ event, wasMs, timeMs: start, offTrail: false, lat: fix.latitude, lon: fix.longitude, acc: fix.accuracy });
    }
  }

  function cancelMove() {
    setMove(null);
    setChoices(null);
    setMoveMessage(null);
  }

  function setOffTrail(on: boolean) {
    setChoices(null);
    setMoveMessage(null);
    if (!move) return;
    if (on) {
      // Off the trail: the pin moves freely and the time stays as it was.
      const centre = mapRef.current?.getCenter();
      setMove({
        ...move, offTrail: true, timeMs: move.wasMs,
        lat: move.lat ?? centre?.lat ?? null, lon: move.lon ?? centre?.lng ?? null, acc: null,
      });
    } else {
      setMove({ ...move, offTrail: false });
      setMoveTime(move.wasMs ?? tMin);
    }
  }

  // The dragged pin's drop, read through a ref so the marker's handler stays current.
  const onDropRef = useRef<(lat: number, lon: number) => void>(() => {});
  onDropRef.current = (lat, lon) => {
    if (!move) return;
    if (move.offTrail) {
      setMove({ ...move, lat, lon, acc: null });
      return;
    }
    const visits = findTrailVisits(sorted, { lat, lon }, radiusNow());
    if (visits.length === 0) {
      // The pin goes back.
      if (move.lat != null && move.lon != null) moveMarkerRef.current?.setLatLng([move.lat, move.lon]);
      setMoveMessage("That's not on your trail — drop it nearer the line, or switch on Off the trail");
    } else if (visits.length === 1) {
      setMoveTime(visits[0].timeMs);
    } else {
      if (move.lat != null && move.lon != null) moveMarkerRef.current?.setLatLng([move.lat, move.lon]);
      setMoveMessage(null);
      setChoices({ kind: "move", visits });
    }
  };

  // A tap on the map outside move mode: add a catch on the trail (finished sessions).
  const onTapRef = useRef<(lat: number, lon: number) => void>(() => {});
  onTapRef.current = (lat, lon) => {
    setSelectedId(null);
    if (move) {
      // 283: by hand, a tap places an event that has no pin yet.
      if (move.offTrail && move.lat == null) setMove({ ...move, lat, lon, acc: null });
      return;
    }
    if (!canEdit || !onAddCatchAt) return;
    const visits = findTrailVisits(sorted, { lat, lon }, radiusNow());
    if (visits.length === 0) {
      setAddAt(null);
      setChoices(null);
    } else if (visits.length === 1) {
      setChoices(null);
      setAddAt(visits[0].timeMs);
    } else {
      setAddAt(null);
      setChoices({ kind: "add", visits });
    }
  };

  function chooseVisit(v: TrailVisit) {
    if (!choices) return;
    if (choices.kind === "move") setMoveTime(v.timeMs);
    else setAddAt(v.timeMs);
    setChoices(null);
  }

  const moveChanged = !!move && (
    move.offTrail
      ? move.lat != null && move.lon != null
        && (move.lat !== Number(move.event.latitude) || move.lon !== Number(move.event.longitude) || !hasPosition(move.event))
      : move.timeMs != null && move.lat != null && move.lon != null
        && (move.timeMs !== move.wasMs || !hasPosition(move.event)
          || move.lat !== Number(move.event.latitude) || move.lon !== Number(move.event.longitude))
  );

  async function saveMove() {
    if (!move || !moveChanged || saving) return;
    setSaving(true);
    try {
      if (move.offTrail) {
        await updateEvent(move.event.id, {
          latitude: move.lat, longitude: move.lon, gps_accuracy: null, position_source: "manual",
        });
      } else {
        const iso = new Date(move.timeMs!).toISOString();
        const fix = deriveFixFromTrail(sorted, iso);
        await updateEvent(move.event.id, {
          event_time: iso,
          latitude: fix.latitude, longitude: fix.longitude, gps_accuracy: fix.accuracy,
          position_source: "trail",
        } as Partial<SessionEvent>);
      }
      toast.success("Event moved");
      setMove(null);
      onMoved?.();
    } catch (err: any) {
      const message = err?.message ?? String(err);
      toast.error(`Couldn't move the event: ${message}`);
      logEvent("error", { context: "event_move", event_id: move.event.id, message }, sessionId);
      // The pin goes back.
      cancelMove();
    } finally {
      setSaving(false);
    }
  }

  // ---- The map ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { center: [54, -2], zoom: 6, zoomControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);
    staticLayerRef.current = L.layerGroup().addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => onTapRef.current(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    const t = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      staticLayerRef.current = null;
      moveMarkerRef.current = null;
      fittedRef.current = "";
    };
    // The container exists only when there is something to show.
  }, [nothingToShow, trailError]);

  // Trail, start and end dots, and the event pins.
  const movingId = move?.event.id ?? null;
  useEffect(() => {
    const map = mapRef.current;
    const layer = staticLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const linePts = sorted.map((p) => [Number(p.latitude), Number(p.longitude)] as [number, number]);
    if (linePts.length > 1) {
      L.polyline(linePts, { color: "hsl(var(--primary))", weight: 4, opacity: 0.85 }).addTo(layer);
    }
    if (linePts.length > 0) {
      L.circleMarker(linePts[0], {
        radius: 7, color: "#ffffff", weight: 2, fillColor: "#16a34a", fillOpacity: 1, interactive: false,
      }).addTo(layer);
      L.circleMarker(linePts[linePts.length - 1], {
        radius: 7, color: "#ffffff", weight: 2, fillColor: "#dc2626", fillOpacity: 1, interactive: false,
      }).addTo(layer);
    }
    for (const e of located) {
      if (e.id === movingId) continue;
      const label = `${TYPE_LABEL[e.event_type] ?? e.event_type} ${formatEventTime(e.event_time)}`.trim();
      const marker = L.marker([Number(e.latitude), Number(e.longitude)], {
        icon: pinIcon(pinColour(e.event_type), {
          manual: e.position_source === "manual",
          selected: e.id === selectedId,
        }),
        title: label,
        alt: label,
        zIndexOffset: e.id === selectedId ? 500 : 0,
      });
      marker.on("click", () => {
        if (movingId) return;
        setAddAt(null);
        setChoices(null);
        setSelectedId(e.id);
      });
      marker.addTo(layer);
    }

    // Fit once per set of points (not on every selection).
    const all = [...linePts, ...located.map((e) => [Number(e.latitude), Number(e.longitude)] as [number, number])];
    // 283: nothing placed yet — the session's or the venue's position.
    if (all.length === 0 && centreLat != null && centreLon != null) all.push([centreLat, centreLon]);
    const key = `${linePts.length}:${centreLat},${centreLon}:${located.map((e) => `${e.id}@${e.latitude},${e.longitude}`).join("|")}`;
    if (all.length > 0 && fittedRef.current !== key) {
      fittedRef.current = key;
      map.invalidateSize();
      if (all.length === 1) map.setView(all[0], 16, { animate: false });
      else map.fitBounds(L.latLngBounds(all), { padding: [30, 30], maxZoom: 17, animate: false });
    }
  }, [sorted, located, selectedId, movingId, nothingToShow, trailError, centreLat, centreLon]);

  // The draggable pin of the event being moved.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!move || move.lat == null || move.lon == null) {
      moveMarkerRef.current?.remove();
      moveMarkerRef.current = null;
      return;
    }
    if (!moveMarkerRef.current) {
      const marker = L.marker([move.lat, move.lon], {
        icon: pinIcon(pinColour(move.event.event_type), { moving: true }),
        draggable: true,
        title: "Pin being moved",
        alt: "Pin being moved",
        zIndexOffset: 1000,
      });
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        onDropRef.current(p.lat, p.lng);
      });
      marker.addTo(map);
      moveMarkerRef.current = marker;
      if (!map.getBounds().contains([move.lat, move.lon])) map.panTo([move.lat, move.lon]);
    } else {
      moveMarkerRef.current.setLatLng([move.lat, move.lon]);
    }
  }, [move]);

  if (trailError) {
    return (
      <div className="rounded-md bg-muted/40 p-4 text-sm space-y-2 text-center">
        <p>Couldn't load the GPS track</p>
        {onRetryTrail && (
          <Button size="sm" variant="outline" onClick={onRetryTrail}>Retry</Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!hasTrail && (
        <p className="text-sm text-muted-foreground">
          {nothingToShow ? "No position for this session or its venue" : "No GPS track for this session"}
        </p>
      )}

      {move && (
        <div className="rounded-md bg-primary/10 text-primary px-3 py-2 text-sm font-medium" role="status">
          {!move.offTrail
            ? "Drag the pin along your trail"
            : move.lat == null ? "Tap the map where it happened" : "Drag the pin to where it happened"}
        </div>
      )}

      {!nothingToShow && (
        <div
          ref={containerRef}
          className="w-full h-[360px] rounded-md overflow-hidden border border-border z-0"
          aria-label="Map of this session's GPS track and events"
        />
      )}

      {/* Move panel */}
      {move && (
        <div className="rounded-md border border-border p-3 space-y-3 text-sm">
          {!move.offTrail && tMax > tMin && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Time on the trail</Label>
              <Slider
                aria-label="Time on the trail"
                min={tMin}
                max={tMax}
                step={60_000}
                value={[move.timeMs ?? tMin]}
                onValueChange={(v) => setMoveTime(v[0])}
              />
              <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                <span>{fmtClock(tMin)}</span>
                <span>{fmtClock(tMax)}</span>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="off-trail-switch">Off the trail</Label>
            <Switch id="off-trail-switch" checked={move.offTrail} onCheckedChange={setOffTrail} disabled={!hasTrail} />
          </div>
          {moveMessage && <p className="text-xs text-destructive" role="alert">{moveMessage}</p>}
          {choices?.kind === "move" && (
            <VisitChoices visits={choices.visits} onChoose={chooseVisit} />
          )}
          <p className="font-mono" data-testid="move-times">
            {move.offTrail
              ? `Time stays ${fmtClock(move.wasMs)}`
              : `Was ${fmtClock(move.wasMs)} → Now ${fmtClock(move.timeMs)}`}
          </p>
          {move.event.event_type === "change" && !move.offTrail && (
            <p className="text-xs text-muted-foreground">Moving a change also moves when your set-up changed.</p>
          )}
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={cancelMove} disabled={saving}>Cancel</Button>
            <Button className="flex-1" onClick={() => void saveMove()} disabled={!moveChanged || saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      )}

      {/* Pin card */}
      {!move && selected && (
        <div className="rounded-md border border-border p-3 space-y-2 text-sm" data-testid="pin-card">
          <p className="font-medium">
            {TYPE_LABEL[selected.event_type] ?? selected.event_type}
            <span className="ml-2 font-mono text-xs text-muted-foreground">{formatEventTime(selected.event_time)}</span>
          </p>
          <p className="text-xs text-muted-foreground">{summarise(selected)}</p>
          {selected.position_source === "manual" && (
            <p className="text-[11px] text-muted-foreground">Placed by hand, off the trail</p>
          )}
          <div className="flex gap-2">
            {onShowInTimeline && (
              <Button size="sm" variant="outline" onClick={() => onShowInTimeline(selected.id)}>
                Show in timeline
              </Button>
            )}
            {canMove && (
              <Button size="sm" onClick={() => void (guardEdit ? guardEdit(() => startMove(selected)) : startMove(selected))}>
                Move
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Add a catch on the trail */}
      {!move && choices?.kind === "add" && (
        <div className="rounded-md border border-border p-3 space-y-2 text-sm">
          <VisitChoices visits={choices.visits} onChoose={chooseVisit} />
        </div>
      )}
      {!move && addAt != null && (
        <div className="rounded-md border border-border p-3 space-y-2 text-sm" data-testid="add-card">
          <p>Add a catch here at {fmtClock(addAt)}?</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setAddAt(null)}>Cancel</Button>
            <Button
              size="sm"
              onClick={() => {
                const at = addAt;
                const open = () => { setAddAt(null); onAddCatchAt?.(at); };
                void (guardEdit ? guardEdit(open) : open());
              }}
            >
              Add catch here
            </Button>
          </div>
        </div>
      )}

      {canEdit && !move && onAddCatchAt && addAt == null && !choices && !selected && (
        <p className="text-[11px] text-muted-foreground">Tap a pin to see it, or tap your trail to add a catch there.</p>
      )}

      {/* Events without a position */}
      {!move && unlocated.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            {unlocated.length} {unlocated.length === 1 ? "event has" : "events have"} no position
          </p>
          {unlocated.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/30 px-3 py-2 text-sm">
              <span className="truncate">
                <span className="font-mono text-xs text-muted-foreground mr-2">{formatEventTime(e.event_time)}</span>
                {TYPE_LABEL[e.event_type] ?? e.event_type}
                <span className="text-xs text-muted-foreground"> · {summarise(e)}</span>
              </span>
              {canMove && !nothingToShow && (
                <span className="flex gap-1.5 shrink-0">
                  {hasTrail && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void (guardEdit ? guardEdit(() => startMove(e, "trail")) : startMove(e, "trail"))}
                    >
                      Place on trail
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void (guardEdit ? guardEdit(() => startMove(e, "manual")) : startMove(e, "manual"))}
                  >
                    {hasTrail ? "Place by hand" : "Place"}
                  </Button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VisitChoices({ visits, onChoose }: { visits: TrailVisit[]; onChoose: (v: TrailVisit) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-sm">You were here more than once</p>
      <div className="flex flex-wrap gap-2">
        {visits.map((v) => (
          <Button key={v.timeMs} size="sm" variant="outline" onClick={() => onChoose(v)}>
            {fmtClock(v.timeMs)} · {Math.round(v.distanceM)} m
          </Button>
        ))}
      </div>
    </div>
  );
}
