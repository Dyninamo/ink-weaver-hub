// Prompt 292/293 — is the signed-in user an admin? Asked of the database (is_admin()); no email list in code.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useIsAdmin() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["is-admin", user?.id ?? null],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("is_admin");
      if (error) throw error;
      return data === true;
    },
  });
  return { isAdmin: q.data === true, isLoading: q.isLoading };
}
