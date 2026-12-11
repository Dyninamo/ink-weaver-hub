// Prompt 310 Task 2.3 — the calls behind "Delete my account". The screen never sends
// delete_shared: an objection to the shared record goes by email (decision 11).
import { supabase } from "@/integrations/supabase/client";

const URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export interface DeletionCounts { sessions_kept: number; sessions_deleted: number }
export type DeleteOutcome =
  | { kind: "deleted" }
  | { kind: "wrong_password" }
  | { kind: "not_signed_in" }
  | { kind: "refused" }
  | { kind: "failed" }       // 502 / 500: not deleted, some files may be gone
  | { kind: "no_answer" };   // we could not tell

async function call(body: Record<string, unknown>): Promise<{ status: number; data: any } | null> {
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) return { status: 401, data: { error: "not_signed_in" } };
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    let data: any = null;
    try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data };
  } catch {
    return null;
  }
}

/** The two counts for the summary, or null when they could not be read. */
export async function deletionDryRun(): Promise<DeletionCounts | "refused" | null> {
  const r = await call({ dry_run: true, source: "web" });
  if (r?.status === 409) return "refused";
  if (!r || r.status !== 200 || typeof r.data?.sessions_kept !== "number") return null;
  return { sessions_kept: r.data.sessions_kept, sessions_deleted: r.data.sessions_deleted ?? 0 };
}

export function outcomeOf(r: { status: number; data: any } | null): DeleteOutcome {
  if (!r) return { kind: "no_answer" };
  if (r.status === 200 && r.data?.deleted === true) return { kind: "deleted" };
  if (r.status === 401) return { kind: r.data?.error === "wrong_password" ? "wrong_password" : "not_signed_in" };
  if (r.status === 409) return { kind: "refused" };
  if (r.status === 502 || r.status === 500) return { kind: "failed" };
  return { kind: "no_answer" };
}

export async function deleteAccount(password: string | null): Promise<DeleteOutcome> {
  return outcomeOf(await call({ confirm: "DELETE", source: "web", ...(password ? { password } : {}) }));
}

/** True only when the sign-in server says this user no longer exists. */
export async function accountIsGone(): Promise<boolean> {
  await supabase.auth.refreshSession();
  const { error } = await supabase.auth.getUser();
  return (error as { code?: string } | null)?.code === "user_not_found";
}

/** After a deletion: the session, everything this app stored on the device, and its caches. */
export async function clearDevice(): Promise<void> {
  try { await supabase.auth.signOut({ scope: "local" }); } catch { /* the account is gone */ }
  try { localStorage.clear(); } catch { /* private mode */ }
  try { sessionStorage.clear(); } catch { /* private mode */ }
  try {
    if (typeof caches !== "undefined") {
      for (const name of await caches.keys()) await caches.delete(name);
    }
  } catch { /* no cache storage */ }
}
