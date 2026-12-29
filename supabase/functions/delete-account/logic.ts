// Prompt 310 Task 2.2 — the rules and the step order of delete-account.
// No Deno or network use: the tests import this file, so tested code is deployed code.

export const BUCKETS = ["notable-fish", "avatars", "diary-logs", "incident-photos"];
export const PAGE = 1000;

export type Source = "app" | "web";
export type BodyCheck =
  | { ok: true; mode: "dry_run"; source: Source }
  | { ok: true; mode: "delete"; source: Source; password: string | null; deleteShared: boolean }
  | { ok: false; mode: "bad"; status: 400; error: string };

/** dry_run needs nothing else; a delete needs confirm === "DELETE" and source app | web. */
export function checkBody(body: unknown): BodyCheck {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, mode: "bad", status: 400, error: "bad_request" };
  const b = body as Record<string, unknown>;
  const source = b.source === "app" || b.source === "web" ? b.source : null;
  if (b.dry_run === true) return { ok: true, mode: "dry_run", source: source ?? "app" };
  if (b.confirm !== "DELETE") return { ok: false, mode: "bad", status: 400, error: "confirm_required" };
  if (!source) return { ok: false, mode: "bad", status: 400, error: "bad_source" };
  const password = typeof b.password === "string" && b.password.length > 0 && b.password.length <= 1000 ? b.password : null;
  return { ok: true, mode: "delete", source, password, deleteShared: b.delete_shared === true };
}

/** Admins and the Claude / Lovable test logins are never deleted; Sindri's login and anglers may be. */
export function mustRefuse(who: { isAdmin: boolean; fixtureAgent: string | null }): boolean {
  return who.isAdmin || who.fixtureAgent === "claude" || who.fixtureAgent === "lovable";
}

// ---------------------------------------------------------------- storage

export interface BucketItem { name: string; isFolder: boolean }
export interface BucketApi {
  /** One page of what sits directly under `prefix` ("" = the top level). Throws on any error. */
  list(bucket: string, prefix: string, limit: number, offset: number): Promise<BucketItem[]>;
  /** Throws on any error. */
  remove(bucket: string, paths: string[]): Promise<void>;
}

export function bucketNotFound(error: unknown): boolean {
  const e = error as { status?: number | string; statusCode?: number | string; message?: string };
  return Number(e?.status ?? e?.statusCode) === 404 || /bucket.*not found|bucket.*does not exist/i.test(e?.message ?? "");
}

async function listLevel(api: BucketApi, bucket: string, prefix: string): Promise<BucketItem[]> {
  const out: BucketItem[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await api.list(bucket, prefix, PAGE, offset);
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

/** Every file under a prefix, at every level (a one-level list returns folders, not their files). */
export async function listFiles(api: BucketApi, bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = [];
  for (const item of await listLevel(api, bucket, prefix)) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isFolder) files.push(...await listFiles(api, bucket, path));
    else files.push(path);
  }
  return files;
}

/** Removes every file under a prefix; returns how many. */
export async function emptyPrefix(api: BucketApi, bucket: string, prefix: string): Promise<number> {
  const files = await listFiles(api, bucket, prefix);
  for (let i = 0; i < files.length; i += PAGE) await api.remove(bucket, files.slice(i, i + PAGE));
  return files.length;
}

/**
 * Empties every top-level folder whose name is no user's id (an upload made with a deleted
 * account's still-valid token). `userIds` must be read AFTER this lists the folders, so a new
 * account's first upload is never taken for an orphan: it is a function, called late.
 */
export async function sweepOrphans(api: BucketApi, buckets: string[], userIds: () => Promise<Set<string>>): Promise<Record<string, number>> {
  const tops: Array<[string, string]> = [];
  for (const bucket of buckets) {
    try { for (const item of await listLevel(api, bucket, "")) if (item.isFolder) tops.push([bucket, item.name]); }
    catch (error) { if (!bucketNotFound(error)) throw error; }
  }
  const removed: Record<string, number> = {};
  for (const bucket of buckets) removed[bucket] = 0;
  if (!tops.length) return removed;
  const users = await userIds();
  for (const [bucket, name] of tops) {
    if (users.has(name)) continue;
    removed[bucket] = (removed[bucket] ?? 0) + await emptyPrefix(api, bucket, name);
  }
  return removed;
}

// ---------------------------------------------------------------- the steps

export interface Counts { sessions_kept: number; sessions_deleted: number }
export interface DeleteDeps {
  userId: string;
  buckets: string[];
  storage: BucketApi;
  refused(): Promise<boolean>;
  dryRun(source: Source): Promise<Counts>;
  hasEmailIdentity(): Promise<boolean>;
  checkPassword(password: string): Promise<boolean>;
  rpcDelete(source: Source, deleteShared: boolean): Promise<Counts & { deletion_id: string }>;
  /** "user not found" is success. */
  deleteLogin(): Promise<void>;
  stampLogin(deletionId: string): Promise<void>;
  /** Step name and counts only: never an email, a user id or row contents. */
  log(step: string, counts?: Record<string, number>): void;
}
export interface Answer { status: number; body: Record<string, unknown> }

async function emptyBuckets(deps: DeleteDeps, total: Record<string, number>): Promise<string | null> {
  for (const bucket of deps.buckets) {
    try {
      total[bucket] = (total[bucket] ?? 0) + await emptyPrefix(deps.storage, bucket, deps.userId);
    } catch (error) {
      if (bucketNotFound(error)) { total[bucket] = total[bucket] ?? 0; continue; }
      return bucket;
    }
  }
  return null;
}

/** Storage, database, storage again, login: an error at any step stops the later ones. */
export async function runDelete(deps: DeleteDeps, body: unknown): Promise<Answer> {
  // 1. accounts that are never deleted
  if (await deps.refused()) { deps.log("refused"); return { status: 409, body: { error: "account_cannot_be_deleted" } }; }

  const check = checkBody(body);
  // 2. the counts for the screen; nothing changes
  if (check.mode === "dry_run") {
    const c = await deps.dryRun(check.source);
    deps.log("dry_run", { sessions_kept: c.sessions_kept, sessions_deleted: c.sessions_deleted });
    return { status: 200, body: { sessions_kept: c.sessions_kept, sessions_deleted: c.sessions_deleted } };
  }
  // 3.
  if (check.mode === "bad") return { status: check.status, body: { error: check.error } };

  // 4. an account with a password proves it
  if (await deps.hasEmailIdentity()) {
    if (!check.password) return { status: 400, body: { error: "password_required" } };
    if (!(await deps.checkPassword(check.password))) { deps.log("wrong_password"); return { status: 401, body: { error: "wrong_password" } }; }
  }

  // 5. files first: a failure here leaves the account whole
  const files: Record<string, number> = {};
  let bad = await emptyBuckets(deps, files);
  if (bad) { deps.log("storage_failed"); return { status: 502, body: { error: "storage", bucket: bad } }; }
  deps.log("storage", files);

  // 6. the database, in one transaction
  let done: Counts & { deletion_id: string };
  try {
    done = await deps.rpcDelete(check.source, check.deleteShared);
  } catch (_e) {
    deps.log("database_failed");
    return { status: 500, body: { error: "Internal error" } };
  }
  deps.log("database", { sessions_kept: done.sessions_kept, sessions_deleted: done.sessions_deleted });

  // 7. anything uploaded while step 6 ran
  bad = await emptyBuckets(deps, files);
  if (bad) { deps.log("storage_failed"); return { status: 502, body: { error: "storage", bucket: bad } }; }

  // 8. the login, then the time on the record
  try {
    await deps.deleteLogin();
  } catch (_e) {
    deps.log("login_failed");
    return { status: 500, body: { error: "Internal error" } };
  }
  try { await deps.stampLogin(done.deletion_id); } catch (_e) { deps.log("stamp_failed"); }
  deps.log("deleted", files);

  // 9.
  return {
    status: 200,
    body: {
      deleted: true, deletion_id: done.deletion_id,
      sessions_kept: done.sessions_kept, sessions_deleted: done.sessions_deleted, files_removed: files,
    },
  };
}
