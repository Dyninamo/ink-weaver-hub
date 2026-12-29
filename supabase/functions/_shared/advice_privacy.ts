/** 319: ownerless records retain the session's own sharing stamp, not a deleted user's preference. */
export function mayUseDiarySummary(summary: { user_id: string | null; fishing_sessions?: { shared_for_advice?: boolean } | null }, callerId: string, optedOut: Set<string>, preferenceReadFailed: boolean): boolean {
  return summary.user_id === callerId || (summary.fishing_sessions?.shared_for_advice === true && !preferenceReadFailed && (summary.user_id === null || !optedOut.has(summary.user_id)));
}
