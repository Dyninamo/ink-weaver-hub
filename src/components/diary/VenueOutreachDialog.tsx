import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
  venueName: string;
  venueId: string;
  sessionId: string;
  contactEmail: string | null;
}

export default function VenueOutreachDialog({
  open,
  onClose,
  venueName,
  venueId,
  sessionId,
  contactEmail,
}: Props) {
  const [email, setEmail] = useState(contactEmail || "");
  const [preview, setPreview] = useState<{ status: string; subject?: string; body?: string; to?: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  useEffect(() => {
    setPreview(null); setPreviewError(null);
    if (!open || !contactEmail) return;
    let cancelled = false;
    setPreviewLoading(true);
    void supabase.functions.invoke("send-venue-report", { body: { session_id: sessionId, venue_id: venueId, preview: true } }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) { console.error("Report preview failed:", error); setPreviewError("Couldn't load the report. Close and try again."); }
      else if (!["preview", "cooldown", "opted_out"].includes(data?.status)) setPreviewError("Couldn't load the report. Close and try again.");
      else setPreview(data);
      setPreviewLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, contactEmail, sessionId, venueId]);
  const blocked = preview?.status === "cooldown" || preview?.status === "opted_out";
  const [sending, setSending] = useState(false);

  async function handleSend() {
    const target = contactEmail || email.trim();
    if (!target) {
      toast.error("Please enter an email address");
      return;
    }
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-venue-report", {
        body: {
          session_id: sessionId,
          venue_id: venueId,
          ...(contactEmail ? {} : { email_override: target }),
        },
      });
      if (error) throw error;

      if (data.status === "sent") {
        toast.success("Report sent to " + venueName);
      } else if (data.status === "cooldown") {
        toast.info(venueName + " was contacted recently — skipping");
      } else if (data.status === "opted_out") {
        toast.info(venueName + " has opted out of emails");
      } else if (data.status === "pending_review") {
        toast.info("Thanks. We'll check that address before anything is sent");
      } else if (data.status === "no_email") {
        toast.info("We have no email address for " + venueName + " yet");
      } else if (data.status === "failed") {
        toast.error("Failed to send — we'll try again later");
      }
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[380px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-diary">
            <Mail className="h-5 w-5 text-primary" />
            Introduce {venueName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {contactEmail ? (
            <>
              <p className="text-sm text-muted-foreground">
                We found <strong>{venueName}</strong>'s email. Send them a
                summary of your session?
              </p>
              <p className="text-sm font-mono bg-muted/50 rounded px-3 py-2">
                {contactEmail}
              </p>
              {previewLoading && <p className="text-sm text-muted-foreground">Loading report…</p>}
              {previewError && <p className="text-sm text-muted-foreground">{previewError}</p>}
              {preview?.status === "cooldown" && <p className="text-sm">{venueName} was contacted recently — skipping</p>}
              {preview?.status === "opted_out" && <p className="text-sm">{venueName} has opted out of emails</p>}
              {preview?.status === "preview" && <><p className="text-sm text-muted-foreground">This is exactly what we will send. It includes your display name.</p><pre className="whitespace-pre-wrap text-xs bg-muted/50 rounded p-3 max-h-60 overflow-y-auto">{preview.subject}{"\n\n"}{preview.body}</pre></>}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Want to introduce <strong>{venueName}</strong> to It's Catching?
                If you know their email, tell us. We'll check it before anything is sent.
              </p>
              <Input
                type="email"
                placeholder="venue@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </>
          )}

          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1 min-h-[44px]"
              onClick={onClose}
            >
              Skip
            </Button>
            {!blocked && <Button
              className="flex-1 min-h-[44px]"
              onClick={handleSend}
              disabled={sending || (contactEmail ? previewLoading || preview?.status !== "preview" : !email.trim())}
            >
              {sending ? (
                "Sending..."
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" /> {contactEmail ? "Send Report" : "Suggest email"}
                </>
              )}
            </Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
