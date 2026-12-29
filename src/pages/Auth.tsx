import { LEGAL, LEGAL_VERSION, SIGN_UP_CONSENT } from "@/lib/legal";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { REDIRECT_KEY, safeRedirect } from "@/lib/authRedirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { toast } from "sonner";
import PasswordField, { PasswordStrengthMeter, scorePassword } from "@/components/auth/PasswordField";

type AuthMode = "sign_in" | "sign_up" | "forgot";

export default function Auth() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Prompt 303: after a Google sign-in the browser may come back without the query string,
  // so the destination is also kept for this tab and read back here.
  const redirect = safeRedirect(searchParams.get("redirect"))
    ?? safeRedirect(sessionStorage.getItem(REDIRECT_KEY))
    ?? "/dashboard";

  const [mode, setMode] = useState<AuthMode>("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [signedUpEmail, setSignedUpEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // If already authenticated, redirect immediately
  useEffect(() => {
    if (!user) return;
    sessionStorage.removeItem(REDIRECT_KEY);
    navigate(redirect, { replace: true });
  }, [user, navigate, redirect]);

  // Handle OAuth callback (Supabase appends tokens to URL hash)
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event) => {
        if (event === "SIGNED_IN") {
          navigate(redirect, { replace: true });
        }
      }
    );
    return () => subscription.unsubscribe();
  }, [navigate, redirect]);

  // Resend cooldown ticker (30s)
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const resendConfirmation = async () => {
    if (!signedUpEmail || resendCooldown > 0) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: signedUpEmail,
      options: { emailRedirectTo: window.location.origin + "/auth?redirect=" + redirect },
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Confirmation email re-sent.");
    setResendCooldown(30);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);

    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/auth",
      });
      setBusy(false);
      if (error) { toast.error(error.message); return; }
      toast.success("Check your email for a reset link.");
      return;
    }

    if (mode === "sign_up") {
      if (scorePassword(password) < 2) {
        setBusy(false);
        toast.error("Please choose a stronger password.");
        return;
      }
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { terms_version: LEGAL_VERSION }, emailRedirectTo: window.location.origin + "/auth?redirect=" + redirect },
      });
      setBusy(false);
      if (error) { toast.error(error.message); return; }
      setSignedUpEmail(email);
      setResendCooldown(30);
      toast.success("Check your email to confirm your account.");
      return;
    }

    // sign_in
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) toast.error(error.message);
    // Navigation handled by onAuthStateChange above
  };

  // Prompt 303: Google sign-in (web only; the phone app has none yet).
  const handleGoogle = async () => {
    localStorage.setItem("ic.pendingTerms", LEGAL_VERSION);
    setGoogleBusy(true);
    sessionStorage.setItem(REDIRECT_KEY, redirect);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin + "/auth?redirect=" + encodeURIComponent(redirect),
      });
      if (result.redirected) return; // the browser is leaving for Google
      if (result.error) {
        console.error("Google sign-in failed:", result.error);
        toast.error(result.error.message || "Google sign-in failed.");
        setGoogleBusy(false);
        return;
      }
      // Session is set; the "already signed in" effect above does the redirect.
    } catch (err) {
      console.error("Google sign-in failed:", err);
      toast.error(err instanceof Error ? err.message : "Google sign-in failed.");
      setGoogleBusy(false);
    }
  };

  const title = mode === "sign_in" ? "Sign In"
    : mode === "sign_up" ? "Create Account"
    : "Reset Password";

  const eyebrow = signedUpEmail
    ? "Check your inbox"
    : mode === "sign_in" ? "Welcome back"
    : mode === "sign_up" ? "Create an account"
    : mode === "forgot" ? "Reset your password"
    : "";

  return (
    <div className="auth-root">
      <div className="text-center mb-6">
        <h1 className="text-2xl md:text-3xl font-diary font-semibold tracking-tight text-foreground">
          It's Catching!
        </h1>
        <div
          className="mt-1 mx-auto w-16 h-px"
          style={{ background: "var(--gild-500)" }}
          aria-hidden="true"
        />
        <p className="mt-2 text-sm text-muted-foreground italic">Your pocket ghillie</p>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center space-y-1 pb-2">
          {eyebrow && (
            <p className="text-[11px] uppercase tracking-widest text-muted-foreground mb-1">
              {eyebrow}
            </p>
          )}
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        </CardHeader>

        <CardContent className="space-y-4">
          {signedUpEmail ? (
            /* Post-signup: check email screen */
            <div className="space-y-4 text-center">
              <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <svg className="w-6 h-6 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold">Check your email</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                  We sent a confirmation link to{" "}
                  <strong className="text-foreground">{signedUpEmail}</strong>. Tap it to finish creating your account.
                </p>
              </div>
              <div className="flex gap-3 w-full">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={resendConfirmation}
                  disabled={busy || resendCooldown > 0}
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend"}
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled
                  title="Coming with SMS Phone Auth"
                >
                  Use SMS ›
                </Button>
              </div>
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                onClick={() => {
                  setSignedUpEmail(null);
                  setMode("sign_in");
                  setPassword("");
                }}
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              {mode !== "forgot" && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={googleBusy || busy}
                    className="w-full h-10 inline-flex items-center justify-center gap-[10px] rounded-md border border-[#747775] bg-white px-3 text-sm leading-5 font-medium text-[#1F1F1F] transition-colors hover:bg-[#F8F8F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 disabled:pointer-events-none"
                  >
                    <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
                    {googleBusy ? "Opening Google…" : "Continue with Google"}
                  </button>
                  <SignUpConsent google />
                  <div className="flex items-center gap-3" role="separator">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs text-muted-foreground">or use your email</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                </>
              )}

              {/* Email/password form */}
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </div>

                {mode !== "forgot" && (
                  <div className="space-y-1">
                    <Label htmlFor="password">Password</Label>
                    <PasswordField
                      id="password"
                      value={password}
                      onChange={setPassword}
                      placeholder={mode === "sign_up" ? "Min 8 characters" : "Your password"}
                      autoComplete={mode === "sign_up" ? "new-password" : "current-password"}
                    />
                    {mode === "sign_up" && <PasswordStrengthMeter password={password} />}
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? "Please wait..." : title}
                </Button>
                {mode === "sign_up" && <SignUpConsent />}
              </form>

              {/* Mode switching */}
              <div className="flex justify-center gap-4 text-sm">
                {mode === "sign_in" && (
                  <>
                    <button
                      className="link-rose"
                      onClick={() => setMode("sign_up")}
                    >
                      Create account
                    </button>
                    <button
                      className="text-muted-foreground hover:underline"
                      onClick={() => setMode("forgot")}
                    >
                      Forgot password?
                    </button>
                  </>
                )}
                {mode !== "sign_in" && (
                  <button
                    className="text-primary hover:underline"
                    onClick={() => setMode("sign_in")}
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SignUpConsent({ google = false }: { google?: boolean }) {
  const text = google ? SIGN_UP_CONSENT.text.replace('By creating an account you confirm', 'If this creates an account, you confirm') : SIGN_UP_CONSENT.text;
  const prefix = text.split('Terms of use')[0];
  return <p className="text-[13px] text-center text-muted-foreground">{prefix}<a href={LEGAL.termsUrl} target="_blank" rel="noopener noreferrer" className="underline">Terms of use</a> and <a href={LEGAL.privacyUrl} target="_blank" rel="noopener noreferrer" className="underline">Privacy policy</a>. {SIGN_UP_CONSENT.sharing}</p>;
}
