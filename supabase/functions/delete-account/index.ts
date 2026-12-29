// Prompt 310 Task 2.2 — Delete my account. The user id comes only from the token.
// POST {confirm, password?, source, dry_run?, delete_shared?}. The rules and the step order are in
// logic.ts; this file only connects them to the database, storage and the sign-in server.
// Logs carry the step name and counts only.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { isAdminEmail } from "../_shared/admin_auth.ts";
import { BUCKETS, mustRefuse, runDelete, sweepOrphans, type BucketApi } from "./logic.ts";

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    // Signed-in users only, before any logic.
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "not_signed_in" }, 401);
    const url = requireEnv("SUPABASE_URL"), anonKey = requireEnv("SUPABASE_ANON_KEY");
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: who, error: whoErr } = await userClient.auth.getUser();
    if (whoErr || !who?.user) return json({ error: "not_signed_in" }, 401);
    const uid = who.user.id;
    const email = who.user.email ?? "";

    let body: unknown = null;
    try { body = await req.json(); } catch (_e) { return json({ error: "bad_request" }, 400); }

    const admin = createClient(url, requireEnv("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

    const storage: BucketApi = {
      async list(bucket, prefix, limit, offset) {
        const { data, error } = await admin.storage.from(bucket).list(prefix, { limit, offset });
        if (error) throw Object.assign(new Error(error.message), { statusCode: error.statusCode });
        // a folder has no id; the placeholder a folder is made with is not a file to count
        return (data ?? []).map((o) => ({ name: o.name, isFolder: o.id == null }));
      },
      async remove(bucket, paths) {
        const { error } = await admin.storage.from(bucket).remove(paths);
        if (error) throw new Error("remove failed");
      },
    };

    const answer = await runDelete({
      userId: uid,
      buckets: BUCKETS,
      storage,
      async refused() {
        const { data, error } = await admin.from("test_fixtures").select("agent").eq("kind", "user").eq("id", uid).maybeSingle();
        if (error) throw new Error("test_fixtures read failed");
        return mustRefuse({ isAdmin: await isAdminEmail(email), fixtureAgent: data?.agent ?? null });
      },
      async dryRun(source) {
        const { data, error } = await admin.rpc("delete_account", { p_user: uid, p_source: source, p_dry_run: true, p_delete_shared: false });
        if (error || !data) throw new Error("dry run failed");
        return data;
      },
      async hasEmailIdentity() {
        const { data, error } = await admin.auth.admin.getUserById(uid);
        if (error || !data?.user) throw new Error("user read failed");
        return (data.user.identities ?? []).some((i) => i.provider === "email");
      },
      async checkPassword(password) {
        if (!email) return false;
        const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const { data, error } = await anon.auth.signInWithPassword({ email, password });
        return !error && data?.user?.id === uid;
      },
      async rpcDelete(source, deleteShared) {
        const { data, error } = await admin.rpc("delete_account", { p_user: uid, p_source: source, p_dry_run: false, p_delete_shared: deleteShared });
        if (error || !data) { console.error("delete-account rpc:", error?.code ?? "no data"); throw new Error("rpc failed"); }
        return data;
      },
      async deleteLogin() {
        const { error } = await admin.auth.admin.deleteUser(uid);
        if (error && error.status !== 404 && !/not found/i.test(error.message ?? "")) throw new Error("deleteUser failed");
      },
      async stampLogin(deletionId) {
        const { error } = await admin.from("account_deletions")
          .update({ login_deleted_at: new Date().toISOString() }).eq("deletion_id", deletionId);
        if (error) throw new Error("stamp failed");
      },
      log(step, counts) { console.log(`delete-account ${step}`, counts ? JSON.stringify(counts) : ""); },
    }, body);

    // A deleted account's token still works for uploads until it expires (question 6), so after a
    // deletion every top-level folder that is no user's id is emptied. A failure here changes
    // nothing for this angler; the next deletion sweeps again.
    if (answer.status === 200 && answer.body.deleted === true) {
      try {
        const swept = await sweepOrphans(storage, BUCKETS, async () => {
          const ids = new Set<string>();
          for (let page = 1; ; page++) {
            const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
            if (error) throw new Error("listUsers failed");
            for (const u of data.users) ids.add(u.id);
            if (data.users.length < 1000) return ids;
          }
        });
        console.log("delete-account sweep", JSON.stringify(swept));
      } catch (e) {
        console.error("delete-account sweep failed:", (e as Error).message);
      }
    }
    return json(answer.body, answer.status);
  } catch (e) {
    console.error("delete-account failed:", (e as Error).message);
    return json({ error: "Internal error" }, 500);
  }
});
