/**
 * Prompt 247 — per-user daily quota for paid AI calls.
 *
 * Call it IMMEDIATELY BEFORE the paid API call, never at the top of the
 * function, so a cache hit or a validation error costs no quota. The counter
 * is checked and incremented atomically in Postgres (consume_ai_quota).
 */
interface RpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}

export const AI_QUOTA_EXCEEDED_MESSAGE = "Daily limit reached - try again tomorrow";

export async function consumeAiQuota(
  admin: RpcClient,
  userId: string,
  fn: string,
  limit: number,
): Promise<boolean> {
  const { data, error } = await admin.rpc("consume_ai_quota", {
    p_user: userId,
    p_function: fn,
    p_limit: limit,
  });
  if (error) { console.error("quota rpc failed", error); return false; } // fail closed
  return data === true;
}
