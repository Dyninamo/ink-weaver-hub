// Prompt 272 — shown once before a saved session is changed: the phone app
// and the web app both edit sessions, and the most recent change is kept.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { needsEditSyncWarning } from "@/lib/editSyncWarning";

/**
 * `guard(action)` runs `action` straight away, or after the warning when it
 * is due. Closing the warning any other way than its two buttons drops the
 * action. Render `dialog` once in the page.
 */
export function useEditSyncWarning(opts: {
  userId: string | null | undefined;
  sessionId: string | null | undefined;
  isActive: boolean;
}) {
  const { userId, sessionId, isActive } = opts;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  const hidden = useRef<boolean | null>(null);
  const acknowledgedFor = useRef<string | null>(null);

  const loadHidden = useCallback(async (): Promise<boolean> => {
    if (hidden.current !== null) return hidden.current;
    if (!userId) return false;
    const { data, error } = await supabase
      .from("user_preferences")
      .select("hide_edit_sync_warning")
      .eq("user_id", userId)
      .maybeSingle();
    // Unknown counts as "not dismissed": showing it once more is the safe side.
    if (error) return false;
    hidden.current = data?.hide_edit_sync_warning === true;
    return hidden.current;
  }, [userId]);

  useEffect(() => {
    hidden.current = null;
    void loadHidden();
  }, [loadHidden]);

  const guard = useCallback(async (action: () => void) => {
    const isHidden = await loadHidden();
    const due = needsEditSyncWarning({
      isActive,
      hidden: isHidden,
      acknowledged: !!sessionId && acknowledgedFor.current === sessionId,
    });
    if (!due) {
      action();
      return;
    }
    pending.current = action;
    setOpen(true);
  }, [loadHidden, isActive, sessionId]);

  function goOn() {
    acknowledgedFor.current = sessionId ?? null;
    const action = pending.current;
    pending.current = null;
    setOpen(false);
    action?.();
  }

  async function dontShowAgain() {
    if (userId) {
      setSaving(true);
      const { error } = await supabase
        .from("user_preferences")
        .upsert({ user_id: userId, hide_edit_sync_warning: true }, { onConflict: "user_id" });
      setSaving(false);
      if (error) {
        toast.error(`Couldn't save "Don't show again": ${error.message}`);
      } else {
        hidden.current = true;
      }
    }
    goOn();
  }

  const dialog = (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o || saving) return;
        // Esc, tapping outside or the close button: the change is cancelled.
        pending.current = null;
        setOpen(false);
      }}
    >
      <DialogContent className="max-w-[380px]">
        <DialogHeader>
          <DialogTitle>Edits sync between your phone and the web app</DialogTitle>
          <DialogDescription className="pt-2 leading-relaxed">
            If this session is also changed on another device, the most recent change is kept and
            the earlier one is replaced.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2 pt-2">
          <Button className="flex-1 min-h-[44px]" onClick={goOn} disabled={saving}>
            OK
          </Button>
          <Button
            variant="outline"
            className="flex-1 min-h-[44px]"
            onClick={dontShowAgain}
            disabled={saving}
          >
            Don't show again
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  return { guard, dialog };
}
