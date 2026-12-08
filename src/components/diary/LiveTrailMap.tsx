// Prompt 282 — the trail map on a running session: read-only (no Move, no add),
// read afresh each time it is opened.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Map as MapIcon, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import SessionTrailMap from "@/components/diary/SessionTrailMap";
import { getSessionTrail, type SessionEvent } from "@/services/diaryService";
import { logEvent } from "@/services/eventLogger";

export default function LiveTrailMap({ sessionId, events }: { sessionId: string; events: SessionEvent[] }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["session-trail", sessionId],
    queryFn: async () => {
      try {
        return await getSessionTrail(sessionId);
      } catch (err: any) {
        logEvent("error", { context: "trail_read", message: err?.message ?? String(err) }, sessionId);
        throw err;
      }
    },
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  return (
    <div className="px-4 pt-4 space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <MapIcon className="h-4 w-4 mr-2" />
        {open ? "Hide map" : "Show map"}
        {open ? <ChevronUp className="h-4 w-4 ml-2" /> : <ChevronDown className="h-4 w-4 ml-2" />}
      </Button>
      {open && (isLoading ? (
        <p className="text-sm text-muted-foreground">Loading map…</p>
      ) : (
        <SessionTrailMap
          sessionId={sessionId}
          trail={data ?? []}
          events={events}
          readOnly
          trailError={isError}
          onRetryTrail={() => void refetch()}
        />
      ))}
    </div>
  );
}
