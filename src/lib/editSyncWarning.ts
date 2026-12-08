// Prompt 272 — when the "edits sync between your phone and the web app"
// warning is due. Kept apart from the dialog so the rule can be tested.
export interface EditSyncWarningState {
  /** fishing_sessions.is_active for the session being changed. */
  isActive: boolean;
  /** user_preferences.hide_edit_sync_warning ("Don't show again"). */
  hidden: boolean;
  /** The user pressed OK for this session since opening the page. */
  acknowledged: boolean;
}

export function needsEditSyncWarning(s: EditSyncWarningState): boolean {
  if (s.isActive) return false; // never during a live session
  return !s.hidden && !s.acknowledged;
}
