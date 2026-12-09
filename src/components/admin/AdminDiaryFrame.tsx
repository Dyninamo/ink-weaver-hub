// Prompt 293 — the frame of every admin diary page: the read-only banner, and the states where the
// page must not load (not an admin, two-step sign-in not passed, the read failed).
import { Link } from "react-router-dom";
import { ArrowLeft, Eye } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import TwoStepChallenge from "@/components/TwoStepChallenge";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { AdminDiaryError } from "@/services/adminDiary";

interface Props {
  title: string;
  backTo?: { to: string; label: string };
  /** Whose diary this page shows; null on the angler list. */
  viewing?: string | null;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  children: React.ReactNode;
}

export default function AdminDiaryFrame({ title, backTo, viewing, isLoading, error, onRetry, children }: Props) {
  const { isAdmin, isLoading: adminLoading } = useIsAdmin();
  const qc = useQueryClient();

  let body: React.ReactNode;
  if (adminLoading) body = <p className="text-sm text-muted-foreground">Loading…</p>;
  else if (!isAdmin) body = <p className="text-sm text-muted-foreground">This page is for admins only.</p>;
  else if (error instanceof AdminDiaryError && error.needsTwoStep) {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Anglers' diaries open only after two-step sign-in. If you have not set up an authenticator app yet,
          do that first in <Link to="/settings" className="text-primary underline">Settings</Link>.
        </p>
        <TwoStepChallenge onVerified={() => { void qc.invalidateQueries({ queryKey: ["admin-diary"] }); }} />
      </div>
    );
  } else if (error) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-destructive">
          {error instanceof AdminDiaryError && error.status === 404 ? "That session was not found for this angler." : "Could not load this page."}
        </p>
        <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>
      </div>
    );
  } else if (isLoading) body = <p className="text-sm text-muted-foreground">Loading…</p>;
  else body = children;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4">
      {backTo && (
        <Link to={backTo.to} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> {backTo.label}
        </Link>
      )}
      <h1 className="text-2xl font-bold text-foreground">{title}</h1>
      <div role="note" className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm text-foreground">
        <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          {viewing
            ? <>Read-only: you are viewing <strong>{viewing}</strong>'s diary. This view is logged.</>
            : <>Read-only: you are viewing the list of anglers. This view is logged.</>}
        </span>
      </div>
      {body}
    </div>
  );
}
