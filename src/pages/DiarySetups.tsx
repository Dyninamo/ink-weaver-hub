// 281: the angler's rod set-ups as a tree: rod weight → rod length → fly line → rig.
// Every level can be deleted (a retire, with Undo); lines and rigs can be renamed.
// Rigs are made by saving from the set-up wizard, so there is no "add" form here.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { logEvent } from "@/services/eventLogger";
import {
  loadTree, renameNode, retireLines, retireRig, undoRetire,
  lastFliesLabel, leaderLabel, lengthLabel, weightLabel,
  type LineNode, type RetireUndo, type RodNode, type TreeRig, type WeightNode,
} from "@/services/rodTree";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const rigTotal = (lines: LineNode[]) => lines.reduce((n, l) => n + l.rigs.length, 0);
const rodLines = (w: WeightNode) => w.rods.flatMap((r) => r.lines);

interface PendingDelete {
  question: string;
  done: string;
  run: () => Promise<RetireUndo>;
  /** What to drop from the list straight away. */
  lineIds: string[];
  rigIds: string[];
}

function shortDate(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function without(tree: WeightNode[], lineIds: string[], rigIds: string[]): WeightNode[] {
  return tree
    .map((w) => ({
      ...w,
      rods: w.rods
        .map((r) => ({
          ...r,
          lines: r.lines
            .filter((l) => !lineIds.includes(l.line.id))
            .map((l) => ({ ...l, rigs: l.rigs.filter((rig) => !rigIds.includes(rig.id)) })),
        }))
        .filter((r) => r.lines.length > 0),
    }))
    .filter((w) => w.rods.length > 0);
}

export default function DiarySetups() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queryKey = ["rod-tree", user?.id];
  const { data: tree, isLoading, error, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: () => loadTree(user!.id),
    enabled: !!user,
  });

  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [editing, setEditing] = useState<{ kind: "line" | "rig"; id: string; value: string } | null>(null);
  const [savingName, setSavingName] = useState(false);

  function report(context: string, e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    logEvent("error", { context, message });
    toast.error(message);
  }

  async function confirmDelete() {
    const p = pending;
    if (!p) return;
    setPending(null);
    // Gone from the list at once; put back if the delete fails.
    queryClient.setQueryData<WeightNode[]>(queryKey, (old) => (old ? without(old, p.lineIds, p.rigIds) : old));
    let undo: RetireUndo;
    try {
      undo = await p.run();
    } catch (e) {
      report("rod_tree_retire", e);
      void refetch();
      return;
    }
    logEvent("rod_tree.retired", { lines: undo.lineIds?.length ?? 0, rigs: undo.rigIds?.length ?? 0 });
    toast(p.done, {
      duration: 8000,
      action: {
        label: "Undo",
        onClick: async () => {
          try {
            await undoRetire(undo);
            logEvent("rod_tree.retire_undone", { lines: undo.lineIds?.length ?? 0, rigs: undo.rigIds?.length ?? 0 });
          } catch (e) {
            report("rod_tree_undo", e);
          }
          void refetch();
        },
      },
    });
  }

  async function saveName() {
    if (!editing || savingName) return;
    setSavingName(true);
    try {
      await renameNode(editing.kind, editing.id, editing.value);
      setEditing(null);
      await refetch();
    } catch (e) {
      report("rod_tree_rename", e);
    } finally {
      setSavingName(false);
    }
  }

  function askDeleteRig(rig: TreeRig) {
    setPending({
      question: `Delete rig ‘${rig.name}’?`,
      done: `Deleted rig ‘${rig.name}’`,
      run: () => retireRig(rig.id),
      lineIds: [],
      rigIds: [rig.id],
    });
  }
  function askDeleteLine(l: LineNode) {
    const n = l.rigs.length;
    setPending({
      question: n > 0 ? `Delete line ‘${l.line.name}’ and its ${plural(n, "rig")}?` : `Delete line ‘${l.line.name}’?`,
      done: `Deleted line ‘${l.line.name}’`,
      run: () => retireLines([l.line.id]),
      lineIds: [l.line.id],
      rigIds: [],
    });
  }
  function askDeleteRod(rod: RodNode) {
    const label = lengthLabel(rod.rod_length_ft);
    setPending({
      question: `Delete ${label} and its ${plural(rod.lines.length, "line")} and ${plural(rigTotal(rod.lines), "rig")}?`,
      done: `Deleted ${weightLabel(rod.rod_weight)} ${label}`,
      run: () => retireLines(rod.lines.map((l) => l.line.id)),
      lineIds: rod.lines.map((l) => l.line.id),
      rigIds: [],
    });
  }
  function askDeleteWeight(w: WeightNode) {
    const lines = rodLines(w);
    const label = weightLabel(w.rod_weight);
    setPending({
      question: `Delete all ${label} rods: ${plural(lines.length, "line")} and ${plural(rigTotal(lines), "rig")}?`,
      done: `Deleted all ${label} rods`,
      run: () => retireLines(lines.map((l) => l.line.id)),
      lineIds: lines.map((l) => l.line.id),
      rigIds: [],
    });
  }

  const nameEditor = (
    <form
      className="flex items-center gap-1 flex-1 min-w-0"
      onSubmit={(e) => { e.preventDefault(); void saveName(); }}
    >
      <Input
        autoFocus
        aria-label="Name"
        maxLength={80}
        value={editing?.value ?? ""}
        onChange={(e) => setEditing((ed) => (ed ? { ...ed, value: e.target.value } : ed))}
        className="h-9"
      />
      <Button type="submit" size="icon" variant="ghost" aria-label="Save" disabled={savingName}>
        <Check className="h-4 w-4" />
      </Button>
      <Button type="button" size="icon" variant="ghost" aria-label="Cancel" onClick={() => setEditing(null)}>
        <X className="h-4 w-4" />
      </Button>
    </form>
  );

  const trash = (label: string, onClick: () => void) => (
    <Button variant="ghost" size="icon" aria-label={label} onClick={onClick} className="shrink-0">
      <Trash2 className="h-4 w-4 text-destructive" />
    </Button>
  );
  const pencil = (label: string, onClick: () => void) => (
    <Button variant="ghost" size="icon" aria-label={label} onClick={onClick} className="shrink-0">
      <Pencil className="h-4 w-4" />
    </Button>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-[440px] mx-auto p-4 space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/diary")} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-semibold">Rod set-ups</h1>
        </div>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center gap-3" role="status">
            <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
            <p className="text-sm text-muted-foreground">Loading your rod set-ups…</p>
          </div>
        ) : error ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3" role="alert">
            <p className="text-sm font-medium">Couldn't load your rod set-ups</p>
            <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
            <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>Retry</Button>
          </div>
        ) : !tree || tree.length === 0 ? (
          <p className="text-center text-muted-foreground py-12">
            No saved rigs yet. Save one when you start a session.
          </p>
        ) : (
          <div className="space-y-6">
            {tree.map((w) => (
              <section key={`w-${w.rod_weight ?? "none"}`} aria-label={weightLabel(w.rod_weight)} className="space-y-2">
                <div className="flex items-center justify-between border-b pb-1">
                  <h2 className="text-lg font-semibold font-mono">{weightLabel(w.rod_weight)}</h2>
                  {trash(`Delete all ${weightLabel(w.rod_weight)} rods`, () => askDeleteWeight(w))}
                </div>

                {w.rods.map((rod) => (
                  <div key={`r-${rod.rod_length_ft ?? "none"}`} className="pl-3 border-l-2 border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-medium">{lengthLabel(rod.rod_length_ft)}</h3>
                      {trash(`Delete ${lengthLabel(rod.rod_length_ft)} rod`, () => askDeleteRod(rod))}
                    </div>

                    {rod.lines.map((l) => (
                      <div key={l.line.id} className="pl-3 border-l-2 border-border space-y-2">
                        <div className="flex items-center gap-1 min-h-[40px]">
                          {editing?.kind === "line" && editing.id === l.line.id ? nameEditor : (
                            <>
                              <div className="flex-1 min-w-0 text-sm font-medium truncate">{l.line.name}</div>
                              {pencil(`Rename line ${l.line.name}`, () => setEditing({ kind: "line", id: l.line.id, value: l.line.name }))}
                              {trash(`Delete line ${l.line.name}`, () => askDeleteLine(l))}
                            </>
                          )}
                        </div>

                        {l.rigs.length === 0 && (
                          <p className="pl-3 text-xs text-muted-foreground">No rigs on this line.</p>
                        )}
                        {l.rigs.map((rig) => {
                          const flies = lastFliesLabel(rig);
                          return (
                            <div key={rig.id} className="ml-3 rounded-lg border bg-card p-3">
                              <div className="flex items-center gap-1">
                                {editing?.kind === "rig" && editing.id === rig.id ? nameEditor : (
                                  <>
                                    <div className="flex-1 min-w-0 text-sm font-semibold truncate">{rig.name}</div>
                                    {pencil(`Rename rig ${rig.name}`, () => setEditing({ kind: "rig", id: rig.id, value: rig.name }))}
                                    {trash(`Delete rig ${rig.name}`, () => askDeleteRig(rig))}
                                  </>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {[leaderLabel(rig) || "No leader set", `${rig.fly_count}-fly`, rig.style].filter(Boolean).join(" · ")}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {flies
                                  ? `Last flies: ${flies}${rig.last_flies_at ? ` (${shortDate(rig.last_flies_at)})` : ""}`
                                  : "No flies kept yet"}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>

      <AlertDialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.question}</AlertDialogTitle>
            <AlertDialogDescription>
              Past sessions keep their record. You can undo this for a few seconds afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
