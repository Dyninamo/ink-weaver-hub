import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { GHILLIE_CONSENT } from "@/lib/legal";
import { toast } from "sonner";

export function useGhillieConsent() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ["ghillie-consent", user?.id];
  const query = useQuery({
    queryKey: key, enabled: !!user, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("legal_acceptances").select("id")
        .eq("user_id", user!.id).eq("kind", "ai").eq("version", GHILLIE_CONSENT.version).maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
  return {
    ready: !!user && !query.isPending,
    agreed: !query.isError && query.data === true,
    async agree(): Promise<boolean> {
      if (!user) return false;
      const { error } = await supabase.from("legal_acceptances").upsert({ user_id: user.id, kind: "ai", version: GHILLIE_CONSENT.version, source: "web" }, { onConflict: "user_id,kind,version", ignoreDuplicates: true });
      if (error) { console.error("Could not save Ghillie agreement:", error); toast.error("Couldn't save that. Try again."); return false; }
      client.setQueryData(key, true);
      await client.invalidateQueries({ queryKey: key });
      return true;
    },
  };
}
