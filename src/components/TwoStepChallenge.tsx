// Prompt 293 — enter the 6-digit code from the authenticator app to finish signing in (two-step sign-in).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  onVerified: () => void;
  /** Shown under the form, e.g. a Sign out button. */
  footer?: React.ReactNode;
}

export default function TwoStepChallenge({ onVerified, footer }: Props) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (cancelled) return;
      const factor = data?.totp?.find((f) => f.status === "verified");
      if (error || !factor) setMessage("No authenticator app is set up for this account. Set one up in Settings.");
      else setFactorId(factor.id);
    });
    return () => { cancelled = true; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true); setMessage(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setBusy(false);
    if (error) { setMessage("That code was not accepted. Try the newest code."); setCode(""); return; }
    onVerified();
  }

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6 text-card-foreground">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Two-step sign-in</h2>
        <p className="text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="two-step-code">Code</Label>
        <Input
          id="two-step-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus
        />
      </div>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <Button type="submit" className="w-full" disabled={busy || !factorId || code.length !== 6}>
        {busy ? "Checking…" : "Continue"}
      </Button>
      {footer}
    </form>
  );
}
