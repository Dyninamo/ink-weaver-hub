// Prompt 293 — /admin/anglers: every angler with at least one diary session. Read-only, logged.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import AdminDiaryFrame from "@/components/admin/AdminDiaryFrame";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { listAnglers } from "@/services/adminDiary";

export default function AdminAnglers() {
  const { isAdmin } = useIsAdmin();
  const q = useQuery({ queryKey: ["admin-diary", "anglers"], queryFn: listAnglers, enabled: isAdmin, retry: false, refetchOnWindowFocus: false });
  return (
    <AdminDiaryFrame title="Anglers" isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
      {q.data?.anglers.length === 0 && <p className="text-sm text-muted-foreground">No angler has a diary session yet.</p>}
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {q.data?.anglers.map((a) => (
          <li key={a.id}>
            <Link to={`/admin/anglers/${a.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium text-card-foreground">
                  {a.display_name || "No display name"}
                  {a.is_test_login && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">test login</span>}
                </span>
                <span className="block text-sm text-muted-foreground">Last session {a.last_session_date ?? "unknown"}</span>
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">{a.session_count} {a.session_count === 1 ? "session" : "sessions"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminDiaryFrame>
  );
}
