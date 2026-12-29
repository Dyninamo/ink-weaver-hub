import { useState } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { GHILLIE_CONSENT, LEGAL } from "@/lib/legal";
export default function GhillieConsentDialog({ open, onAgree, onDecline }: { open: boolean; onAgree: () => Promise<unknown>; onDecline: () => void }) {
  const [saving, setSaving] = useState(false);
  return <AlertDialog open={open} onOpenChange={(value) => { if (!value && !saving) onDecline(); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{GHILLIE_CONSENT.title}</AlertDialogTitle><AlertDialogDescription>{GHILLIE_CONSENT.body}</AlertDialogDescription></AlertDialogHeader>
      <a href={LEGAL.privacyUrl} target="_blank" rel="noopener noreferrer" className="text-sm underline">{GHILLIE_CONSENT.policyLink}</a>
      <AlertDialogFooter><AlertDialogCancel disabled={saving} onClick={onDecline}>{GHILLIE_CONSENT.decline}</AlertDialogCancel><Button disabled={saving} onClick={async () => { setSaving(true); try { await onAgree(); } finally { setSaving(false); } }}>{GHILLIE_CONSENT.agree}</Button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
