// Prompt 293 — Settings, admins only: set up (or remove) an authenticator app for two-step sign-in.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIsAdmin } from "@/hooks/useIsAdmin";

interface Enrolment { factorId: string; qr: string; secret: string }

export default function TwoStepSettings() {
  const { isAdmin } = useIsAdmin();
  const qc = useQueryClient();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const factors = useQuery({
    queryKey: ["two-step-factors"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data;
    },
  });

  if (!isAdmin) return null;
  const verified = factors.data?.totp?.find((f) => f.status === "verified") ?? null;

  async function start() {
    setBusy(true); setMessage(null);
    // A set-up that was started and never finished blocks a new one: clear it first.
    for (const f of factors.data?.all ?? []) {
      if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${Date.now()}` });
    setBusy(false);
    if (error || !data) { setMessage(error?.message ?? "Could not start the set-up."); return; }
    setEnrolment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!enrolment) return;
    setBusy(true); setMessage(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrolment.factorId, code: code.trim() });
    setBusy(false);
    if (error) { setMessage("That code was not accepted. Try the newest code."); setCode(""); return; }
    setEnrolment(null); setCode("");
    setMessage("Two-step sign-in is on. You will be asked for a code each time you sign in.");
    void qc.invalidateQueries({ queryKey: ["two-step-factors"] });
  }

  async function remove() {
    if (!verified) return;
    setBusy(true); setMessage(null);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: verified.id });
    setBusy(false);
    setMessage(error ? "Could not turn it off. Sign in with your code first, then try again." : "Two-step sign-in is off.");
    void qc.invalidateQueries({ queryKey: ["two-step-factors"] });
  }

  return (
    <>
      <div className="settings-section-label">Two-step sign-in</div>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
        {factors.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {factors.isError && <p role="alert" className="text-sm text-destructive">Could not read your two-step settings.</p>}

        {factors.data && !enrolment && (verified ? (
          <>
            <p className="text-sm">On. An authenticator app code is asked for when you sign in.</p>
            <Button variant="outline" size="sm" onClick={() => void remove()} disabled={busy}>Turn off</Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Needed to open the anglers' diaries. You will need an authenticator app on your phone.
            </p>
            <Button size="sm" onClick={() => void start()} disabled={busy}>Set up authenticator app</Button>
          </>
        ))}

        {enrolment && (
          <form onSubmit={confirm} className="space-y-3">
            <p className="text-sm">Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
            <img src={enrolment.qr} alt="QR code for the authenticator app" className="h-44 w-44 rounded-md bg-white p-2" />
            <p className="text-xs text-muted-foreground break-all">
              Can't scan? Type this key into the app: <span className="font-mono">{enrolment.secret}</span>
            </p>
            <div className="space-y-2">
              <Label htmlFor="two-step-setup-code">Code</Label>
              <Input
                id="two-step-setup-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="max-w-[10rem]"
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy || code.length !== 6}>Turn on</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setEnrolment(null); setCode(""); }}>Cancel</Button>
            </div>
          </form>
        )}
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        <p className="text-sm">
          <Link to="/admin/anglers" className="text-primary underline">Anglers' diaries (read-only, logged)</Link>
        </p>
      </div>
    </>
  );
}
