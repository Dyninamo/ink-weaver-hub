// VenuePickerOverlay — mid-session venue switch (prompt 149 §6).
// Mirrors the AskGhillieOverlay phase pattern: full-page body mounted by
// ActiveSessionShell with the EndPill still visible at z-60.
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { logEvent } from "@/services/eventLogger";
import { eventFixFields, type LastFix } from "@/lib/useSessionTrailRecorder";
import SessionBeatChoice from "./SessionBeatChoice";

interface VenueOption {
  venue_id?: string;
  name: string;
  waterType: "stillwater" | "river" | null;
}

function classifyWaterType(raw: string | null | undefined): "stillwater" | "river" | null {
  if (!raw) return null;
  const v = raw.toLowerCase();
  if (v.includes("river")) return "river";
  if (v.includes("stillwater") || v.includes("reservoir") || v.includes("loch") || v.includes("lough")) {
    return "stillwater";
  }
  return null;
}

interface Props {
  sessionId: string;
  currentVenueName: string;
  activeRodIndex: number;
  lastFix: () => LastFix | null;
  onClose: () => void;
  onSwitched: (newVenueName: string, newVenueType: "stillwater" | "river" | null) => void;
}

export default function VenuePickerOverlay({
  sessionId, currentVenueName, activeRodIndex, lastFix, onClose, onSwitched,
}: Props) {
  const [search, setSearch] = useState("");
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);
  const [beatRiver, setBeatRiver] = useState<VenueOption | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("venues_new")
        .select("venue_id, name, water_types(water_type)")
        .eq("is_active", true)
        .eq("is_searchable", true)
        .order("name")
        .limit(2000);
      // 292: the database already left out test venues that are not this user's.
      if (cancelled) return;
      const list: VenueOption[] = ((data ?? []) as any[]).map((v: any) => ({
        venue_id: v.venue_id,
        name: v.name,
        waterType: classifyWaterType(v.water_types?.water_type),
      }));
      setVenues([{ name: "Home", waterType: null }, ...list]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const filteredVenues = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Home is always visible regardless of search query (prompt 144 promise).
    const home = venues.find((v) => v.name === "Home");
    const realVenues = venues.filter((v) => v.name !== "Home");
    const filtered = q
      ? realVenues.filter((v) => v.name.toLowerCase().includes(q))
      : realVenues;
    return home ? [home, ...filtered.slice(0, 200)] : filtered.slice(0, 200);
  }, [venues, search]);

  async function handlePick(venue: VenueOption) {
    if (picking) return;
    if (venue.name === currentVenueName) return;
    setPicking(true);
    try {
      const isHome = venue.name === "Home";
      const updatePayload: Record<string, unknown> = {
        venue_name: venue.name,
        venue_id: venue.venue_id ?? null,
      };
      if (isHome) {
        // Switching to Home: clear FK to the previous real venue, otherwise
        // downstream joins follow venue_id and pick the wrong row (prompt 165).
        updatePayload.venue_id = null;
      } else if (venue.waterType) {
        updatePayload.venue_type = venue.waterType;
      }
      const { error } = await supabase
        .from("fishing_sessions")
        .update(updatePayload)
        .eq("id", sessionId);
      if (error) throw error;

      // Emit a Change event so the journal reflects the switch.
      const nowIso = new Date().toISOString();
      await supabase.from("session_events").insert({
        session_id: sessionId,
        event_type: "change",
        event_time: nowIso,
        rod_index: activeRodIndex,
        ...eventFixFields(lastFix()),
        change_from: { venue: currentVenueName } as any,
        change_to: { venue: venue.name } as any,
        change_reason: "mid-session venue switch",
      } as any);

      logEvent("venue.switched", {
        session_id: sessionId,
        from: currentVenueName,
        to: venue.name,
      }, sessionId);

      toast.success(`Switched to ${venue.name}`);
      onSwitched(venue.name, venue.waterType);
    } catch (err: any) {
      console.error("venue switch failed", err);
      toast.error(err?.message || "Couldn't switch venue");
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className="max-w-[440px] mx-auto p-4 space-y-4 pb-32">
      <div className="flex items-center gap-3">
        <button onClick={onClose} aria-label="Close" className="p-2 -ml-2">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="text-lg font-semibold font-diary">Switch venue</h2>
      </div>

      {beatRiver ? <SessionBeatChoice key={beatRiver.venue_id} river={beatRiver} disabled={picking}
        fix={(() => {
          const position = lastFix();
          return position ? { lat: position.latitude, lng: position.longitude, source: "gps",
            accuracy: position.accuracy, timestamp: Date.parse(position.timestamp) } : null;
        })()}
        onChoose={handlePick} onBack={() => setBeatRiver(null)} /> : <>
      <Input
        placeholder="Filter venues…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoFocus
      />

      {loading && (
        <p className="text-sm text-muted-foreground py-6 text-center">Loading venues…</p>
      )}

      {!loading && (
        <ul className="space-y-1">
          {filteredVenues.map((v) => {
            const isCurrent = v.name === currentVenueName;
            return (
              <li key={v.name}>
                <button
                  type="button"
                  onClick={() => {
                    if (v.venue_id && v.waterType === "river") setBeatRiver(v);
                    else handlePick(v);
                  }}
                  className="w-full text-left rounded-md border px-3 py-2 hover:bg-muted/40 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={isCurrent || picking}
                >
                  <div className="text-sm font-medium">
                    {v.name}
                    {isCurrent && (
                      <span className="ml-2 text-[10px] uppercase tracking-wide text-muted-foreground">current</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">{v.waterType ?? "—"}</div>
                </button>
              </li>
            );
          })}
          {filteredVenues.length === 0 && (
            <li className="text-sm text-muted-foreground py-6 text-center">No venues match.</li>
          )}
        </ul>
      )}
      </>}
    </div>
  );
}
