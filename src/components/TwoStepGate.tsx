// Prompt 293 — when the account has an authenticator app set up, signing in is finished only after
// its code. Accounts without one (every non-admin: only admins are offered it) pass straight through.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import TwoStepChallenge from "@/components/TwoStepChallenge";

export default function TwoStepGate({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const [needsCode, setNeedsCode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setNeedsCode(false);
    if (!user) return;
    // If this cannot be read the app still opens: the admin diary view checks two-step on the server.
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (cancelled || error || !data) return;
      setNeedsCode(data.nextLevel === "aal2" && data.currentLevel !== "aal2");
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  if (!needsCode) return <>{children}</>;
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <TwoStepChallenge
        onVerified={() => setNeedsCode(false)}
        footer={<Button type="button" variant="ghost" className="w-full" onClick={() => void signOut()}>Sign out</Button>}
      />
    </div>
  );
}
