// 281: pick a saved rig from the rod tree, one level at a time:
// rod weight → rod length → fly line → rig. 305: the last three rigs used sit on top.
import { useState } from "react";
import { ArrowLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  recentRigs, lastFliesLabel, leaderLabel, lengthLabel, rigPathLabel, weightLabel,
  type TreeLine, type TreeRig, type WeightNode,
} from "@/services/rodTree";

interface Props {
  tree: WeightNode[];
  busy?: boolean;
  onPickExisting: (line: TreeLine, rig: TreeRig) => void;
  onPickNew: () => void;
  onCancel: () => void;
}

const LEVEL_TITLE = ["Rod weight", "Rod length", "Fly line", "Rig"] as const;

export default function ChooserView({ tree, busy, onPickExisting, onPickNew, onCancel }: Props) {
  // How far the angler has drilled: indexes into weight, rod, line.
  const [picked, setPicked] = useState<number[]>([]);
  const recent = recentRigs(tree, 3);

  const weight = picked.length > 0 ? tree[picked[0]] : null;
  const rod = weight && picked.length > 1 ? weight.rods[picked[1]] : null;
  const lineNode = rod && picked.length > 2 ? rod.lines[picked[2]] : null;
  const level = lineNode ? 3 : rod ? 2 : weight ? 1 : 0;

  const crumbs = [
    weight ? weightLabel(weight.rod_weight) : null,
    rod ? lengthLabel(rod.rod_length_ft) : null,
    lineNode ? lineNode.line.name : null,
  ].filter(Boolean).join(" · ");

  const rowClass = (only: boolean) => cn(
    "w-full min-h-[56px] text-left px-4 py-3 rounded-lg border bg-card transition-colors",
    "flex items-center justify-between gap-3 hover:border-primary disabled:opacity-60",
    only && "border-primary ring-1 ring-primary/40",
  );

  function drill(i: number) {
    setPicked((p) => [...p, i]);
  }

  let rows: JSX.Element[];
  if (level === 0) {
    rows = tree.map((w, i) => {
      const rigs = w.rods.reduce((n, r) => n + r.lines.reduce((m, l) => m + l.rigs.length, 0), 0);
      return (
        <li key={`w-${w.rod_weight ?? "none"}`}>
          <button type="button" className={rowClass(tree.length === 1)} aria-current={tree.length === 1 || undefined} onClick={() => drill(i)}>
            <span className="text-base font-semibold">{weightLabel(w.rod_weight)}</span>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              {rigs} rig{rigs === 1 ? "" : "s"} <ChevronRight className="h-4 w-4" />
            </span>
          </button>
        </li>
      );
    });
  } else if (level === 1) {
    rows = weight!.rods.map((r, i) => (
      <li key={`r-${r.rod_length_ft ?? "none"}`}>
        <button type="button" className={rowClass(weight!.rods.length === 1)} aria-current={weight!.rods.length === 1 || undefined} onClick={() => drill(i)}>
          <span className="text-base font-semibold">{lengthLabel(r.rod_length_ft)}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {r.lines.length} line{r.lines.length === 1 ? "" : "s"} <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      </li>
    ));
  } else if (level === 2) {
    rows = rod!.lines.map((l, i) => (
      <li key={l.line.id}>
        <button type="button" className={rowClass(rod!.lines.length === 1)} aria-current={rod!.lines.length === 1 || undefined} onClick={() => drill(i)}>
          <span className="text-base font-semibold truncate">{l.line.name}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
            {l.rigs.length} rig{l.rigs.length === 1 ? "" : "s"} <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      </li>
    ));
  } else {
    rows = lineNode!.rigs.map((rig) => {
      const leader = leaderLabel(rig);
      const flies = lastFliesLabel(rig);
      return (
        <li key={rig.id}>
          <button
            type="button"
            disabled={busy}
            className={rowClass(lineNode!.rigs.length === 1)}
            aria-current={lineNode!.rigs.length === 1 || undefined}
            aria-label={`Use rig "${rig.name}"`}
            onClick={() => onPickExisting(lineNode!.line, rig)}
          >
            <span className="min-w-0">
              <span className="block text-base font-semibold truncate">{rig.name}</span>
              <span className="block text-xs text-muted-foreground truncate">
                {[leader || "No leader set", `${rig.fly_count}-fly`, rig.style].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-xs text-muted-foreground truncate">
                {flies ? `Last flies: ${flies}` : "No flies kept — you'll pick them next"}
              </span>
            </span>
          </button>
        </li>
      );
    });
    if (rows.length === 0) {
      rows = [<li key="none" className="text-sm text-muted-foreground px-1 py-3">No rigs on this line yet.</li>];
    }
  }

  return (
    <div className="space-y-5 py-2">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">Pick a rig</h3>
          <p className="text-sm text-muted-foreground">Use a saved rig, or create a new one.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>

      {recent.length > 0 && (
        <section aria-labelledby="recent-rigs-title" className="space-y-2">
          <h4 id="recent-rigs-title" className="text-xs font-medium text-muted-foreground px-1">Last used</h4>
          <ul role="list" className="space-y-2">
            {recent.map(({ line, rig }, i) => {
              const flies = lastFliesLabel(rig);
              const path = rigPathLabel(line, rig);
              return (
                <li key={rig.id}>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Use ${path}`}
                    onClick={() => onPickExisting(line, rig)}
                    className={cn(
                      "w-full text-left rounded-xl px-4 py-3 min-h-[64px] transition-colors disabled:opacity-60",
                      i === 0
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "border bg-card hover:border-primary",
                    )}
                  >
                    <span className="flex items-center gap-2 text-base font-semibold">
                      {i === 0 && <RotateCcw className="h-4 w-4 shrink-0" />}
                      <span className="truncate">{i === 0 ? "Same as last time" : rig.name}</span>
                    </span>
                    <span className={cn("block text-sm truncate", i === 0 ? "opacity-90" : "text-muted-foreground")}>
                      {path}
                    </span>
                    <span className={cn("block text-xs truncate", i === 0 ? "opacity-80" : "text-muted-foreground")}>
                      {flies || "No flies kept"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="space-y-2">
        <div className="flex items-center gap-2 min-h-[36px]">
          {level > 0 && (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setPicked((p) => p.slice(0, -1))}>
              <ArrowLeft className="h-4 w-4 mr-1" /> Back
            </Button>
          )}
          <div className="text-xs font-medium text-muted-foreground px-1">
            {LEVEL_TITLE[level]}{crumbs ? ` · ${crumbs}` : ""}
          </div>
        </div>
        <ul role="list" className="space-y-2">{rows}</ul>
      </div>

      <div className="pt-2">
        <Button variant="outline" className="w-full min-h-[48px]" onClick={onPickNew}>
          Create new rig
        </Button>
      </div>
    </div>
  );
}
