import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Copy, UserPlus, Share2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useShareLink } from "@/hooks/useShareLink";

interface InviteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  groupName: string;
  profileId: string;
  existingMemberIds: string[];
  onInvited: () => void;
}

interface SearchResult {
  profile_id: string;
  display_name: string;
}

const InviteDialog = ({
  open, onOpenChange, groupId, groupName, profileId, existingMemberIds, onInvited,
}: InviteDialogProps) => {
  const { toast } = useToast();
  const { groupInviteLink } = useShareLink();
  const [keep, setKeep] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [inviting, setInviting] = useState<string | null>(null);

  const handleSearch = async (text: string) => {
    setSearch(text);
    if (text.trim().length < 2) {
      setResults([]);
      return;
    }

    setSearching(true);
    const { data } = await supabase
      .from("user_profiles")
      .select("profile_id, display_name")
      .ilike("display_name", `%${text.trim()}%`)
      .limit(10);

    if (data) {
      setResults(
        data.filter(
          (u) => !existingMemberIds.includes(u.profile_id) && u.profile_id !== profileId
        )
      );
    }
    setSearching(false);
  };

  const handleInvite = async (result: SearchResult) => {
    setInviting(result.profile_id);

    const { error } = await supabase.from("group_memberships").insert({
      group_id: groupId,
      profile_id: result.profile_id,
      role: "member",
      status: "invited",
      invited_by_profile_id: profileId,
      invited_at: new Date().toISOString(),
    });

    if (error) {
      if (error.code === "23505") {
        toast({ title: "Already invited", description: `${result.display_name} already has a pending invite` });
      } else {
        toast({ variant: "destructive", title: "Error", description: error.message });
      }
    } else {
      toast({ title: "Invite sent", description: `Invite sent to ${result.display_name}` });
      setResults((prev) => prev.filter((r) => r.profile_id !== result.profile_id));
      onInvited();
    }

    setInviting(null);
  };

  const handleCopyLink = async () => {
    try {
      const link = await groupInviteLink(groupId, keep);
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied" });
    } catch { toast({ title: "Invite link failed", variant: "destructive" }); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite to {groupName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          {/* Search */}
          <div className="space-y-2">
            <Label>Search by name</Label>
            <Input
              placeholder="Type a name…"
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
            />
          </div>

          {/* Results */}
          {results.length > 0 && (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {results.map((r) => (
                <div key={r.profile_id} className="flex items-center justify-between py-2 px-2 rounded hover:bg-muted/50">
                  <span className="text-sm text-foreground">{r.display_name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={inviting === r.profile_id}
                    onClick={() => handleInvite(r)}
                    className="gap-1"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Invite
                  </Button>
                </div>
              ))}
            </div>
          )}

          {search.trim().length >= 2 && results.length === 0 && !searching && (
            <p className="text-sm text-muted-foreground">No users found</p>
          )}

          <Separator />

          {/* Share links */}
          <div className="space-y-2">
            <Label>Or share invite link</Label>
            <div className="flex items-center gap-2"><Checkbox id="keep-invite-link" checked={keep} onCheckedChange={(v) => setKeep(v === true)} /><Label htmlFor="keep-invite-link">Keep this link</Label></div>
            <p className="text-xs text-muted-foreground">Links stop working after 30 days unless you keep them.</p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 gap-2" onClick={handleCopyLink}>
                <Copy className="h-4 w-4" />
                Copy Link
              </Button>
              <ShareInviteButton groupId={groupId} groupName={groupName} keep={keep} />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

function ShareInviteButton({ groupId, groupName, keep }: { groupId: string; groupName: string; keep: boolean }) {
  const { shareGroupInvite } = useShareLink();
  const [sharing, setSharing] = useState(false);

  const handleShare = async () => {
    setSharing(true);
    await shareGroupInvite(groupId, groupName, keep);
    setSharing(false);
  };

  return (
    <Button variant="outline" className="flex-1 gap-2" disabled={sharing} onClick={handleShare}>
      <Share2 className="h-4 w-4" />
      {sharing ? "Sharing…" : "Share Invite"}
    </Button>
  );
}

export default InviteDialog;
