import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { beatsOf, beatChoiceFor, type BeatFix, type BeatRow } from "@/lib/beatChoice";

export interface SessionVenue {
  venue_id?: string;
  name: string;
  waterType: "stillwater" | "river" | null;
}

interface Props {
  river: SessionVenue;
  fix?: BeatFix | null;
  requestGps?: boolean;
  disabled?: boolean;
  onChoose: (venue: SessionVenue) => void;
  onBack: () => void;
}

// Shared by both diary pickers: deciding which water never writes a session.
export default function SessionBeatChoice({ river, fix, requestGps, disabled, onChoose, onBack }: Props) {
  const [gps, setGps] = useState<BeatFix | null>(null);
  const automaticallyChosen = useRef(false);
  const { data: beats, isPending, isError, refetch } = useQuery({
    queryKey: ["session-beats", river.venue_id],
    queryFn: async () => {
      const rows: BeatRow[] = [];
      for (let offset = 0; ; ) {
        const { data, error } = await supabase.from("venues_new")
          .select("venue_id, name, parent_id, latitude, longitude")
          .eq("parent_id", river.venue_id!).eq("level", "beat").eq("is_active", true)
          .order("name").order("venue_id").range(offset, offset + 999);
        if (error) throw error;
        if (!data?.length) break;
        rows.push(...data);
        offset += data.length;
      }
      return beatsOf(river.venue_id!, rows);
    },
  });

  useEffect(() => {
    if (beats?.length === 0 && !automaticallyChosen.current) {
      automaticallyChosen.current = true;
      onChoose(river);
    }
  }, [beats, river, onChoose]);

  useEffect(() => {
    if (!requestGps || !beats?.length || !navigator.geolocation) return;
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(position => {
      if (!cancelled) setGps({ lat: position.coords.latitude, lng: position.coords.longitude,
        source: "gps", accuracy: position.coords.accuracy, timestamp: position.timestamp });
    }, () => {}, { enableHighAccuracy: true, timeout: 7500, maximumAge: 60_000 });
    return () => { cancelled = true; };
  }, [requestGps, beats]);

  if (isPending || beats?.length === 0) return <div className="space-y-2">
    <p className="text-sm text-muted-foreground">Checking beats…</p>
    <Button variant="ghost" onClick={onBack}>Back to the list</Button>
  </div>;

  const choice = beatChoiceFor({ venue_id: river.venue_id! }, beats ?? [], fix ?? gps);
  const chooseBeat = (beat: BeatRow) => onChoose({ venue_id: beat.venue_id, name: beat.name, waterType: river.waterType });
  return <section className="space-y-3" aria-label="Choose a beat">
    <h2 className="text-lg font-semibold font-diary">Which beat on the {river.name}?</h2>
    {isError && <div className="text-sm text-muted-foreground">
      Couldn't load beats. Choose the whole river or try again.
      <Button variant="ghost" onClick={() => refetch()}>Try again</Button>
    </div>}
    {choice.suggestion && <Button className="w-full h-auto min-h-[44px] whitespace-normal" disabled={disabled}
      onClick={() => chooseBeat(choice.suggestion!)}>You're near {choice.suggestion.name}. Use this beat</Button>}
    <Button variant="outline" className="w-full h-auto min-h-[44px] whitespace-normal" disabled={disabled}
      onClick={() => onChoose(river)}>I don't know: the whole {river.name}</Button>
    {choice.beats.map(beat => <Button key={beat.venue_id} variant="outline"
      className="w-full h-auto min-h-[44px] justify-start whitespace-normal" disabled={disabled}
      onClick={() => chooseBeat(beat)}>
      {beat.name}{beat.distanceKm != null ? ` · ${beat.distanceKm.toFixed(1)} km` : ""}
    </Button>)}
    <Button variant="ghost" disabled={disabled} onClick={onBack}>Back to the list</Button>
  </section>;
}