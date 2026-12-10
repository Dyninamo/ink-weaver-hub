// 281: saved rod set-ups as a tree (rod weight → rod length → fly line → rig).
// The only code that touches angler_lines / angler_rigs. Every call runs as the signed-in
// user (RLS is owner-only, 280). A failed write throws a RodTreeError: the caller shows it
// in a toast and logs it; nothing here swallows an error.
import { supabase } from "@/integrations/supabase/client";
import {
  positionsForFlyCount,
  type FlyEntry,
  type FlyPosition,
  type LeaderMaterial,
  type RodSetupState,
} from "@/components/diary/setup/vocabulary";
import { compareEventTime } from "@/lib/eventTime";
import {
  setupFromEvents,
  type FliesOnCast,
  type RodStartRow,
  type SessionEvent,
} from "@/services/diaryService";

export interface TreeLine {
  id: string;
  rod_weight: number | null;
  rod_length_ft: number | null;
  line_profile: string | null;
  name: string;
  retired_at: string | null;
  updated_at: string;
}
export interface TreeRig {
  id: string;
  line_id: string;
  name: string;
  leader_id: number | null;
  leader_material: LeaderMaterial | null;
  leader_length_ft: number | null;
  leader_strength_lb: number | null;
  fly_count: 1 | 2 | 3 | 4 | 5 | 6;
  style: string | null;
  last_flies: Record<string, any> | null;
  last_flies_at: string | null;
  last_used_at: string | null;
  retired_at: string | null;
  updated_at: string;
}
export interface LineNode { line: TreeLine; rigs: TreeRig[] }
export interface RodNode { rod_weight: number | null; rod_length_ft: number | null; lines: LineNode[] }
export interface WeightNode { rod_weight: number | null; rods: RodNode[] }

export class RodTreeError extends Error {
  code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = "RodTreeError";
    this.code = code;
  }
}

const LINE_COLS = "id, rod_weight, rod_length_ft, line_profile, name, retired_at, updated_at";
const RIG_COLS =
  "id, line_id, name, leader_id, leader_material, leader_length_ft, leader_strength_lb, fly_count, style, last_flies, last_flies_at, last_used_at, retired_at, updated_at";
const NAME_TAKEN = "There is already one called that here";
const LEADER_MATERIALS: LeaderMaterial[] = ["nylon", "copolymer", "mono", "fluoro", "furled"];

function fail(context: string, error: { message?: string; code?: string } | null): never {
  throw new RodTreeError(`${context}: ${error?.message ?? "unknown error"}`, error?.code ?? null);
}

// ---------------------------------------------------------------- pure helpers

/** Stored lengths and strengths have one decimal; compare at that precision. */
function oneDp(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(Number(n))) return null;
  return Math.round(Number(n) * 10) / 10;
}
function norm(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}
function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}
/** Ascending, a missing value last. */
function nullsLast(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}
function cleanName(name: string): string {
  return name.trim().slice(0, 80);
}

/** Group live lines and rigs: weights ascending (unknown last), lengths ascending (unknown
 *  last), lines by name, rigs by last use (newest first, never used last). */
export function groupTree(lines: TreeLine[], rigs: TreeRig[]): WeightNode[] {
  const rigsByLine = new Map<string, TreeRig[]>();
  for (const r of rigs) {
    if (r.retired_at) continue;
    const list = rigsByLine.get(r.line_id) ?? [];
    list.push(r);
    rigsByLine.set(r.line_id, list);
  }
  const weights: WeightNode[] = [];
  for (const line of lines) {
    if (line.retired_at) continue;
    const length = oneDp(line.rod_length_ft);
    let w = weights.find((x) => x.rod_weight === line.rod_weight);
    if (!w) { w = { rod_weight: line.rod_weight, rods: [] }; weights.push(w); }
    let rod = w.rods.find((x) => oneDp(x.rod_length_ft) === length);
    if (!rod) { rod = { rod_weight: line.rod_weight, rod_length_ft: length, lines: [] }; w.rods.push(rod); }
    const lineRigs = (rigsByLine.get(line.id) ?? []).slice().sort((a, b) => {
      const ta = ms(a.last_used_at);
      const tb = ms(b.last_used_at);
      if (ta !== tb) {
        if (ta === null) return 1;
        if (tb === null) return -1;
        return tb - ta;
      }
      return a.name.localeCompare(b.name);
    });
    rod.lines.push({ line, rigs: lineRigs });
  }
  weights.sort((a, b) => nullsLast(a.rod_weight, b.rod_weight));
  for (const w of weights) {
    w.rods.sort((a, b) => nullsLast(a.rod_length_ft, b.rod_length_ft));
    for (const rod of w.rods) rod.lines.sort((a, b) => a.line.name.localeCompare(b.line.name));
  }
  return weights;
}

export function allLineNodes(tree: WeightNode[]): LineNode[] {
  return tree.flatMap((w) => w.rods.flatMap((r) => r.lines));
}

/** The rig used most recently, with its line; null when no rig has been used. */
export function lastUsedRig(tree: WeightNode[]): { line: TreeLine; rig: TreeRig } | null {
  let best: { line: TreeLine; rig: TreeRig } | null = null;
  let bestAt = -Infinity;
  for (const node of allLineNodes(tree)) {
    for (const rig of node.rigs) {
      const at = ms(rig.last_used_at);
      if (at !== null && at > bestAt) { bestAt = at; best = { line: node.line, rig }; }
    }
  }
  return best;
}

/** 305: the live rigs used most recently, newest first, each with its line. A rig never
 *  used is left out (retired rigs and lines are not in the tree). Ties keep tree order. */
export function recentRigs(tree: WeightNode[], n = 3): { line: TreeLine; rig: TreeRig }[] {
  const used: { line: TreeLine; rig: TreeRig; at: number }[] = [];
  for (const node of allLineNodes(tree)) {
    for (const rig of node.rigs) {
      const at = ms(rig.last_used_at);
      if (at !== null && !rig.retired_at) used.push({ line: node.line, rig, at });
    }
  }
  used.sort((a, b) => b.at - a.at);
  return used.slice(0, Math.max(0, n)).map(({ line, rig }) => ({ line, rig }));
}

function clampFlyCount(n: unknown): RodSetupState["flyCount"] {
  const v = Number(n);
  return (Number.isInteger(v) && v >= 1 && v <= 6 ? v : 1) as RodSetupState["flyCount"];
}

/** A rig's last flies as the wizard's entries. Reads the phone's shape
 *  ({ name, displayName, hookSize }) and the PWA's session shape ({ pattern, size }). */
export function rigFlies(lastFlies: Record<string, any> | null, flyCount: number): RodSetupState["flies"] {
  const out: RodSetupState["flies"] = {};
  if (!lastFlies || typeof lastFlies !== "object") return out;
  for (const pos of positionsForFlyCount(flyCount)) {
    const f = lastFlies[pos];
    if (!f) continue;
    const rawName = typeof f === "string" ? f : f.name ?? f.displayName ?? f.pattern;
    if (typeof rawName !== "string" || !rawName.trim()) continue;
    const rawSize = typeof f === "string" ? null : f.size ?? f.hookSize ?? null;
    const size = rawSize == null || rawSize === "" || !Number.isFinite(Number(rawSize)) ? null : Number(rawSize);
    const entry: FlyEntry = { name: rawName.trim(), size };
    out[pos] = entry;
  }
  return out;
}

/** The wizard state for a saved rig on its line. */
export function rigToSetup(line: TreeLine, rig: TreeRig): RodSetupState {
  const flyCount = clampFlyCount(rig.fly_count);
  return {
    rodWeight: line.rod_weight,
    rodLengthFt: line.rod_length_ft == null ? null : Number(line.rod_length_ft),
    lineProfile: line.line_profile,
    leaderId: rig.leader_id,
    leaderMaterial: rig.leader_material,
    leaderLengthFt: rig.leader_length_ft == null ? null : Number(rig.leader_length_ft),
    leaderStrengthLb: rig.leader_strength_lb == null ? null : Number(rig.leader_strength_lb),
    style: rig.style,
    flyCount,
    flies: rigFlies(rig.last_flies, flyCount),
  };
}

type RigIdentity = Pick<TreeRig, "leader_id" | "leader_material" | "leader_length_ft" | "leader_strength_lb" | "fly_count" | "style">;
type SetupIdentity = Pick<RodSetupState, "leaderId" | "leaderMaterial" | "leaderLengthFt" | "leaderStrengthLb" | "flyCount" | "style">;

/** Same rig: leader, fly count and style. Flies and name are not part of a rig's identity. */
export function sameRig(rig: RigIdentity, setup: SetupIdentity): boolean {
  return (
    (rig.leader_id ?? null) === (setup.leaderId ?? null) &&
    (rig.leader_material ?? null) === (setup.leaderMaterial ?? null) &&
    oneDp(rig.leader_length_ft) === oneDp(setup.leaderLengthFt) &&
    oneDp(rig.leader_strength_lb) === oneDp(setup.leaderStrengthLb) &&
    Number(rig.fly_count) === Number(setup.flyCount) &&
    norm(rig.style) === norm(setup.style)
  );
}

/** Same line on the same rod: weight, length and profile (case and outer spaces ignored). */
export function sameLine(
  line: Pick<TreeLine, "rod_weight" | "rod_length_ft" | "line_profile">,
  setup: Pick<RodSetupState, "rodWeight" | "rodLengthFt" | "lineProfile">,
): boolean {
  return (
    (line.rod_weight ?? null) === (setup.rodWeight ?? null) &&
    oneDp(line.rod_length_ft) === oneDp(setup.rodLengthFt) &&
    norm(line.line_profile) === norm(setup.lineProfile)
  );
}

/** The wizard's flies as stored on a session and on a rig: { pattern, size } per position. */
export function setupFliesToCast(setup: Pick<RodSetupState, "flyCount" | "flies">): FliesOnCast {
  const out: FliesOnCast = {};
  for (const pos of positionsForFlyCount(setup.flyCount)) {
    const f = setup.flies[pos as FlyPosition];
    if (f?.name?.trim()) out[pos] = { pattern: f.name.trim(), size: f.size ?? null };
  }
  return out;
}

// ---- labels shared by the chooser and the tree screen

export function weightLabel(w: number | null): string {
  return w == null ? "Weight not set" : `${w}#`;
}
export function lengthLabel(ft: number | null): string {
  const v = oneDp(ft);
  return v == null ? "Length not set" : `${v}ft`;
}
export function leaderLabel(rig: Pick<TreeRig, "leader_material" | "leader_length_ft" | "leader_strength_lb">): string {
  const len = oneDp(rig.leader_length_ft);
  const lb = oneDp(rig.leader_strength_lb);
  return [len != null ? `${len}ft` : null, rig.leader_material, lb != null ? `${lb}lb` : null]
    .filter(Boolean)
    .join(" ");
}
export function rigPathLabel(line: TreeLine, rig: TreeRig): string {
  return [weightLabel(line.rod_weight), lengthLabel(line.rod_length_ft), line.name, rig.name].join(" · ");
}
export function lastFliesLabel(rig: Pick<TreeRig, "last_flies" | "fly_count">): string {
  const flies = rigFlies(rig.last_flies, clampFlyCount(rig.fly_count));
  return positionsForFlyCount(clampFlyCount(rig.fly_count))
    .map((pos) => flies[pos])
    .filter((f): f is FlyEntry => !!f)
    .map((f) => (f.size != null ? `${f.name} #${f.size}` : f.name))
    .join(" · ");
}

// ---- session end: which rigs get their last flies

export interface RigRodRow extends RodStartRow { angler_rig_id: string | null }
/** `change_to` keys that mean the rod no longer matches its rig (what ChangeFlow writes). */
export const RIG_BREAKING_KEYS = ["style", "line_type", "leader", "droppers"] as const;

export type RigWriteBack =
  | { rigId: string; rodIndex: number; flies: FliesOnCast }
  | { rigId: string; rodIndex: number; skipped: string };

/** For each session rod linked to a rig: the cast to keep on the rig, or why it is skipped. */
export function rigWriteBacks(rods: RigRodRow[], events: SessionEvent[]): RigWriteBack[] {
  const out: RigWriteBack[] = [];
  const ordered = [...events].sort(compareEventTime);
  for (const rod of rods) {
    if (!rod.angler_rig_id) continue;
    const mine = ordered.filter((e) => ((e as any).rod_index ?? 0) === rod.rod_index);
    let broken: string | null = null;
    for (const e of mine) {
      if (e.event_type !== "change" || !e.change_to || typeof e.change_to !== "object") continue;
      const key = RIG_BREAKING_KEYS.find((k) => k in e.change_to);
      if (key) { broken = key; break; }
    }
    if (broken) { out.push({ rigId: rod.angler_rig_id, rodIndex: rod.rod_index, skipped: broken }); continue; }
    const flies = setupFromEvents(rod, events, rod.rod_index).flies_on_cast;
    if (flies && Object.keys(flies).length > 0) {
      out.push({ rigId: rod.angler_rig_id, rodIndex: rod.rod_index, flies });
    } else {
      out.push({ rigId: rod.angler_rig_id, rodIndex: rod.rod_index, skipped: "no_flies" });
    }
  }
  return out;
}

// ---------------------------------------------------------------- database

async function liveLines(userId: string): Promise<TreeLine[]> {
  const { data, error } = await supabase
    .from("angler_lines").select(LINE_COLS).eq("user_id", userId).is("retired_at", null);
  if (error) fail("Couldn't load your lines", error);
  return (data ?? []) as unknown as TreeLine[];
}

/** The signed-in angler's live tree. */
export async function loadTree(userId: string): Promise<WeightNode[]> {
  const [lines, rigsRes] = await Promise.all([
    liveLines(userId),
    supabase.from("angler_rigs").select(RIG_COLS).eq("user_id", userId).is("retired_at", null),
  ]);
  if (rigsRes.error) fail("Couldn't load your rigs", rigsRes.error);
  return groupTree(lines, (rigsRes.data ?? []) as unknown as TreeRig[]);
}

/** Save a set-up: reuse the matching line and rig, or make them. */
export async function saveToTree(
  userId: string, setup: RodSetupState, name: string, includeFlies: boolean,
): Promise<{ line: TreeLine; rig: TreeRig; created: boolean }> {
  const now = new Date().toISOString();
  const flies = setupFliesToCast(setup);
  const fliesPatch = includeFlies && Object.keys(flies).length > 0
    ? { last_flies: flies as any, last_flies_at: now }
    : {};

  // 1. the line
  let line = (await liveLines(userId)).find((l) => sameLine(l, setup)) ?? null;
  if (!line) {
    const profile = setup.lineProfile?.trim() || null;
    const { data, error } = await supabase
      .from("angler_lines")
      .insert({
        user_id: userId,
        rod_weight: setup.rodWeight,
        rod_length_ft: oneDp(setup.rodLengthFt),
        line_profile: profile,
        name: cleanName(profile ?? "") || "No line set",
      })
      .select(LINE_COLS)
      .single();
    if (error?.code === "23505") {
      // made in another tab or on the phone a moment ago
      line = (await liveLines(userId)).find((l) => sameLine(l, setup)) ?? null;
      if (!line) fail("Couldn't save the line", error);
    } else if (error) {
      fail("Couldn't save the line", error);
    } else {
      line = data as unknown as TreeLine;
    }
  }

  // 2. the rig
  const { data: rigRows, error: rigsErr } = await supabase
    .from("angler_rigs").select(RIG_COLS).eq("line_id", line!.id).is("retired_at", null);
  if (rigsErr) fail("Couldn't load the rigs on this line", rigsErr);
  const existing = ((rigRows ?? []) as unknown as TreeRig[]).find((r) => sameRig(r, setup));
  if (existing) {
    const { data, error } = await supabase
      .from("angler_rigs")
      // 306: saving a set-up that matches a rig is a use, not an edit — no updated_at (305 trigger keeps it).
      .update({ last_used_at: now, ...fliesPatch })
      .eq("id", existing.id)
      .select(RIG_COLS)
      .single();
    if (error) fail("Couldn't update the rig", error);
    return { line: line!, rig: data as unknown as TreeRig, created: false };
  }

  const base = cleanName(name) || "Rig";
  let lastError: { message?: string; code?: string } | null = null;
  for (const suffix of ["", " (2)", " (3)"]) {
    const { data, error } = await supabase
      .from("angler_rigs")
      .insert({
        user_id: userId,
        line_id: line!.id,
        name: base.slice(0, 80 - suffix.length) + suffix,
        leader_id: setup.leaderId,
        leader_material: LEADER_MATERIALS.includes(setup.leaderMaterial as LeaderMaterial) ? setup.leaderMaterial : null,
        leader_length_ft: oneDp(setup.leaderLengthFt),
        leader_strength_lb: oneDp(setup.leaderStrengthLb),
        fly_count: setup.flyCount,
        style: setup.style?.trim().slice(0, 40) || null,
        last_used_at: now,
        ...fliesPatch,
      })
      .select(RIG_COLS)
      .single();
    if (!error) return { line: line!, rig: data as unknown as TreeRig, created: true };
    lastError = error;
    if (error.code !== "23505") break;
  }
  if (lastError?.code === "23505") throw new RodTreeError(NAME_TAKEN, "23505");
  fail("Couldn't save the rig", lastError);
}

/** 305: picking a rig is not an edit of it, so `updated_at` is not sent (phone ⇄ PWA sync is
 *  last edit wins on `updated_at`); the `rig_touch_updated_at` trigger keeps the old value. */
export async function markRigUsed(rigId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("angler_rigs").update({ last_used_at: now }).eq("id", rigId);
  if (error) fail("Couldn't mark the rig as used", error);
}

export async function renameNode(kind: "line" | "rig", id: string, name: string): Promise<string> {
  const clean = cleanName(name);
  if (!clean) throw new RodTreeError("Give it a name");
  const { data, error } = await supabase
    .from(kind === "line" ? "angler_lines" : "angler_rigs")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error?.code === "23505") throw new RodTreeError(NAME_TAKEN, "23505");
  if (error) fail("Couldn't rename it", error);
  if (!data?.length) throw new RodTreeError("Couldn't rename it: not found");
  return clean;
}

export interface RetireUndo { rigIds?: string[]; lineIds?: string[] }

export async function retireRig(rigId: string): Promise<RetireUndo> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("angler_rigs").update({ retired_at: now, updated_at: now }).eq("id", rigId).select("id");
  if (error) fail("Couldn't delete the rig", error);
  if (!data?.length) throw new RodTreeError("Couldn't delete the rig: not found");
  return { rigIds: [rigId] };
}

/** Retire lines with one timestamp; the database retires each line's live rigs with it (280). */
export async function retireLines(lineIds: string[]): Promise<RetireUndo> {
  if (lineIds.length === 0) return { lineIds: [] };
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("angler_lines").update({ retired_at: now, updated_at: now }).in("id", lineIds).select("id");
  if (error) fail("Couldn't delete", error);
  if ((data?.length ?? 0) !== lineIds.length) throw new RodTreeError("Couldn't delete everything: some lines were not found");
  return { lineIds };
}

/** Bring back exactly these rows. A line brings back the rigs retired with it (280). */
export async function undoRetire(undo: RetireUndo): Promise<void> {
  const now = new Date().toISOString();
  let clashes = 0;
  for (const id of undo.lineIds ?? []) {
    const { error } = await supabase
      .from("angler_lines").update({ retired_at: null, updated_at: now }).eq("id", id);
    if (error?.code === "23505") clashes++;
    else if (error) fail("Couldn't undo", error);
  }
  for (const id of undo.rigIds ?? []) {
    const { error } = await supabase
      .from("angler_rigs").update({ retired_at: null, updated_at: now }).eq("id", id);
    if (error?.code === "23505") clashes++;
    else if (error) fail("Couldn't undo", error);
  }
  if (clashes > 0) {
    throw new RodTreeError(
      "Couldn't undo: one with the same details or name was made in the meantime, so it stays deleted",
      "23505",
    );
  }
}

/** Keep the flies last fished on a rig (PWA session shape). */
export async function writeBackLastFlies(rigId: string, flies: FliesOnCast): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("angler_rigs")
    .update({ last_flies: flies as any, last_flies_at: now }) // 305: a use, not an edit
    .eq("id", rigId);
  if (error) fail("Couldn't keep the flies on the rig", error);
}
