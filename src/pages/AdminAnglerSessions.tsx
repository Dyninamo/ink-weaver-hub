// Prompt 293 — /admin/anglers/:anglerId: one angler's sessions. Read-only, logged.
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import AdminDiaryFrame from "@/components/admin/AdminDiaryFrame";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { listSessions } from "@/services/adminDiary";

export default function AdminAnglerSessions() {
  const { anglerId = "" } = useParams();
  const { isAdmin } = useIsAdmin();
  const q = useQuery({
    queryKey: ["admin-diary", "sessions", anglerId], queryFn: () => listSessions(anglerId),
    enabled: isAdmin && !!anglerId, retry: false, refetchOnWindowFocus: false,
  });
  const name = q.data?.angler.display_name || "this angler";
  return (
    <AdminDiaryFrame
      title={q.data ? `${name}: sessions` : "Sessions"} viewing={q.data ? name : "this angler"}
      backTo={{ to: "/admin/anglers", label: "Anglers" }}
      isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}
    >
      {q.data?.sessions.length === 0 && <p className="text-sm text-muted-foreground">No sessions.</p>}
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {q.data?.sessions.map((s) => (
          <li key={s.id}>
            <Link to={`/admin/anglers/${anglerId}/sessions/${s.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium text-card-foreground">{s.venue_name || "No venue"}</span>
                <span className="block text-sm text-muted-foreground">
                  {s.session_date ?? "No date"} · {time(s.start_time)}–{s.is_active ? "running" : time(s.end_time)}
                </span>
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">{s.catch_count} {s.catch_count === 1 ? "fish" : "fish"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminDiaryFrame>
  );
}

function time(iso: string | null): string {
  if (!iso) return "?";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
}
