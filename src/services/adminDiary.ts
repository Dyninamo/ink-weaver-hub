// Prompt 293 — the admin's read-only view of an angler's diary. Every call goes through the
// admin-view-diary function, which logs it; nothing here writes or recomputes anything.
import { supabase } from "@/integrations/supabase/client";
import type { FishingSession, SessionEvent, TrailPoint } from "@/services/diaryService";

export interface AdminAngler {
  id: string; display_name: string | null; session_count: number;
  last_session_date: string | null; is_test_login: boolean;
}
export interface AdminSessionRow {
  id: string; venue_name: string | null; venue_id: string | null; venue_type: string | null;
  session_date: string | null; start_time: string | null; end_time: string | null;
  is_active: boolean | null; catch_count: number;
}
export interface AdminAnglerRef { id: string; display_name: string | null }
export interface AdminOpenSession {
  angler: AdminAnglerRef;
  session: FishingSession & Record<string, unknown>;
  events: SessionEvent[];
  rods: Array<Record<string, any>>;
  trail: TrailPoint[];
  weather: Array<Record<string, any>>;
  summary: Record<string, any> | null;
}

export class AdminDiaryError extends Error {
  constructor(message: string, public status: number) { super(message); }
  get needsTwoStep() { return this.status === 403 && this.message === "two-step sign-in required"; }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-view-diary", { body });
  if (error) {
    const res = (error as any).context as Response | undefined;
    let message = error.message;
    try { const j = await res?.clone().json(); if (j?.error) message = String(j.error); } catch { /* keep message */ }
    throw new AdminDiaryError(message, res?.status ?? 0);
  }
  return data as T;
}

export const listAnglers = () => call<{ anglers: AdminAngler[] }>({ action: "list_anglers" });
export const listSessions = (anglerId: string) =>
  call<{ angler: AdminAnglerRef; sessions: AdminSessionRow[] }>({ action: "list_sessions", angler_id: anglerId });
export const openSession = (anglerId: string, sessionId: string) =>
  call<AdminOpenSession>({ action: "open_session", angler_id: anglerId, session_id: sessionId });
