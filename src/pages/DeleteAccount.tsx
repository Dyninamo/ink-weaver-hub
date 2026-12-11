// Prompt 310 Task 2.3 — Delete my account. A public page: signed out it asks the angler to sign in
// and come back; signed in it shows the summary, then the password and DELETE fields.
// The wording is fixed (lovable instructions/attachments/310/account_deletion_wording.md).
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import {
  accountIsGone, clearDevice, deleteAccount, deletionDryRun, type DeletionCounts,
} from "@/services/accountDeletion";

const PRIVACY = "privacy@itscatching.fish";
const FAILED = "Your account has not been deleted. Some of your photos and logs may already have been removed. Try again.";
const NO_ANSWER = "We could not tell whether your account was deleted. Check your connection and try again.";

export default function DeleteAccount() {
  const navigate = useNavigate();
  const { user, isLoading } = useAuth();
  const [counts, setCounts] = useState<DeletionCounts | "refused" | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<null | { google: boolean }>(null);

  const providers: string[] = (user?.app_metadata?.providers as string[] | undefined) ?? [];
  const hasPassword = (user?.identities ?? []).some((i) => i.provider === "email") || providers.includes("email");
  const usesGoogle = (user?.identities ?? []).some((i) => i.provider === "google") || providers.includes("google");

  useEffect(() => {
    if (!user || done) return;
    let live = true;
    deletionDryRun().then((c) => { if (live) setCounts(c); });
    return () => { live = false; };
  }, [user?.id, done]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = async () => {
    const google = usesGoogle;
    await clearDevice();
    setDone({ google });
  };

  const submit = async () => {
    setBusy(true);
    setMessage(null);
    const r = await deleteAccount(hasPassword ? password : null);
    if (r.kind === "deleted") { await finish(); setBusy(false); return; }
    if (r.kind === "wrong_password") setMessage("That password is not right.");
    else if (r.kind === "failed") setMessage(FAILED);
    else if (r.kind === "refused") setMessage("This account cannot be deleted here.");
    else if (r.kind === "not_signed_in") {
      if (await accountIsGone()) { await finish(); setBusy(false); return; }
      navigate("/auth?redirect=%2Fdelete-account");
    } else setMessage(NO_ANSWER);
    setBusy(false);
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-xl px-5 py-8 space-y-5 text-sm leading-relaxed">{children}</div>
    </div>
  );

  if (done) {
    return shell(
      <>
        <h1 className="text-xl font-semibold">Account deleted</h1>
        <p>
          Your account has been deleted. Our analysis copy is cleaned by tomorrow night, and backup copies are
          removed as they are overwritten. If It's Catching is on another phone or tablet, remove the app from
          it: your diary may still be stored there.
        </p>
        {done.google && (
          <p>To remove It's Catching from your Google account, see Google Account → Security.</p>
        )}
      </>,
    );
  }

  if (isLoading) {
    return shell(<Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />);
  }

  if (!user) {
    return shell(
      <>
        <h1 className="text-xl font-semibold">Delete your account</h1>
        <p>Sign in to the account you want to delete. You will come back to this page.</p>
        <Button onClick={() => navigate("/auth?redirect=%2Fdelete-account")}>Sign in</Button>
      </>,
    );
  }

  const n = counts && counts !== "refused" ? counts.sessions_kept : 0;
  const m = counts && counts !== "refused" ? counts.sessions_deleted : 0;
  const ready = word === "DELETE" && (!hasPassword || password.length > 0) && !!counts && counts !== "refused";

  return shell(
    <>
      <h1 className="text-xl font-semibold">Delete your account</h1>

      {counts === undefined && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
      {counts === null && (
        <p className="text-destructive">We could not read your account just now. Check your connection and open this page again.</p>
      )}
      {counts === "refused" && <p className="text-destructive">This account cannot be deleted here.</p>}

      {counts && counts !== "refused" && (
        <>
          <div>
            <p className="font-semibold">Deleted from our servers straight away</p>
            <ul className="list-disc pl-5 mt-1 space-y-1">
              <li>Your login, email address and name</li>
              <li>Your diary: every session, note, photo, voice transcript and GPS trail</li>
              <li>Your saved rods, lines and rigs</li>
              <li>Your questions to the Ghillie, favourites and share links</li>
              {m > 0 && <li>{m} sessions you kept private</li>}
            </ul>
          </div>

          <div>
            <p className="font-semibold">Kept, with nothing that says it was yours</p>
            <ul className="list-disc pl-5 mt-1 space-y-1">
              {n > 0 && (
                <li>
                  The fishing record of the {n} sessions you shared: the water, the date, how long you fished and
                  the weather; each catch's species, size, fly, depth, method and time, and where on the water it
                  was caught; your fly changes and the tackle set-up you logged. It stays in the figures and maps
                  that help other anglers.
                </li>
              )}
              <li>Waters you asked us to add</li>
            </ul>
          </div>

          {n > 0 && (
            <p>
              We remove your name, email and account from this record. At a water few people fish, someone who
              knows you were there could still recognise a catch as yours. To have your shared catches removed as
              well, email {PRIVACY} before you delete. It is free.
            </p>
          )}

          <p>
            If you subscribed through the App Store or Google Play, cancel there first. Deleting your account
            does not stop the payments.
          </p>
          <p>
            <span className="font-semibold">How long it takes.</span> Our servers: at once. Our own analysis
            copy: by tomorrow night. Backup copies are removed as they are overwritten, and never used to bring
            an account back.
          </p>
          <p>
            This cannot be undone. If you sign up again you start with an empty diary. Want a copy of your diary
            first? Ask us at {PRIVACY} before you delete.
          </p>

          <div className="space-y-4 pt-2">
            {hasPassword && (
              <div className="space-y-1.5">
                <Label htmlFor="delete-password">Your password</Label>
                <Input id="delete-password" type="password" autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="delete-word">Type DELETE to confirm</Label>
              <Input id="delete-word" autoComplete="off" autoCapitalize="characters"
                value={word} onChange={(e) => setWord(e.target.value)} />
            </div>
            {message && <p role="alert" className="text-destructive">{message}</p>}
            <Button variant="destructive" className="w-full" disabled={!ready || busy} onClick={submit}>
              {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete my account for good
            </Button>
          </div>
        </>
      )}

      <p className="pt-2">
        <Link to="/settings" className="text-primary underline">Back to Settings</Link>
      </p>
    </>,
  );
}
