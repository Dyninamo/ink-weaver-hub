import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RigSoFarCard, RodWeightStep, RodLengthStep, LineStep, StyleStep, DroppersStep, FliesStep } from "./wizardSteps";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import LeaderPicker, { EMPTY_LEADER, type LeaderValue } from "@/components/diary/LeaderPicker";
import FlyPicker from "@/components/diary/FlyPicker";
import {
  EMPTY_ROD_SETUP,
  linesForWeight,
  rodLengthInchesForWeight,
  rodMedianInchesForWeight,
  inchesToFt,
  positionsForFlyCount,
  positionLabel,
  type RodSetupState,
  type FlyPosition,
} from "./vocabulary";
import { logEvent } from "@/services/eventLogger";
import ChooserView from "./ChooserView";
import SaveRigPromptDialog from "./SaveRigPromptDialog";
import { isPresetComplete, buildCommitPayload } from "./presetSchema";
import {
  loadTree, markRigUsed, rigToSetup, sameLine, sameRig, allLineNodes,
  type TreeLine, type TreeRig, type WeightNode,
} from "@/services/rodTree";

type Phase = "rod" | "line" | "leader" | "style" | "droppers" | "flies";
const PHASES: Phase[] = ["rod", "line", "leader", "style", "droppers", "flies"];
const PHASE_LABEL: Record<Phase, string> = {
  rod: "Rod",
  line: "Line",
  leader: "Leader",
  style: "Style",
  droppers: "Droppers",
  flies: "Flies",
};

interface SetupWizardProps {
  userId: string;
  venueName: string;
  venueWaterType: "stillwater" | "river" | null;
  onCancel: () => void;
  onComplete: (commit: WizardCommit) => Promise<void> | void;
}

export interface WizardCommit {
  rod: RodSetupState;
  keepLimit: number | null;
  savePreset: { name: string; includeFlies: boolean } | null;
  /** 281: the saved line and rig this set-up was picked from; null for a new set-up. */
  anglerLineId: string | null;
  anglerRigId: string | null;
}

export default function SetupWizard({
  userId,
  venueName,
  venueWaterType,
  onCancel,
  onComplete,
}: SetupWizardProps) {
  const [phase, setPhase] = useState<Phase>("rod");
  const [rodSubStep, setRodSubStep] = useState<"weight" | "length">("weight");
  const [state, setState] = useState<RodSetupState>(EMPTY_ROD_SETUP);
  const [lengthInches, setLengthInches] = useState<number | null>(null);
  const [lengthUnit, setLengthUnit] = useState<"ft" | "m">("ft");
  const [committing, setCommitting] = useState(false);
  // 205 §10.2 — null until profile loads (or stays null if no default set).
  const [keepLimit, setKeepLimit] = useState<string | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  // Synchronous double-fire guard. See prompt 203 §2.
  const commitInFlightRef = useRef(false);
  // Records dialog disposition so onOpenChange's outside-click branch only
  // fires when neither button was clicked.
  const dialogDispositionRef = useRef<null | "save" | "skip">(null);

  // Fly picker sheet
  const [flyPickerPos, setFlyPickerPos] = useState<FlyPosition | null>(null);

  // Chooser state
  const [tree, setTree] = useState<WeightNode[]>([]);
  const rigCount = useMemo(() => allLineNodes(tree).reduce((n, l) => n + l.rigs.length, 0), [tree]);
  // 281: the saved rig the wizard was filled from. Cleared when the angler changes the rod;
  // checked again at Start, so a set-up edited away from the rig is treated as a new one.
  const pickedRef = useRef<{ line: TreeLine; rig: TreeRig } | null>(null);
  const [presetsLoaded, setPresetsLoaded] = useState(false);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [mode, setMode] = useState<"choose" | "wizard">("choose");
  // Per prompt 204 §4.1 — non-null. Default "new" before chooser flips it.
  const [path, setPath] = useState<"existing" | "new">("new");

  // Save-prompt dialog
  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [savePromptName, setSavePromptName] = useState("");
  const [savePromptIncludeFlies, setSavePromptIncludeFlies] = useState(false);

  // -------- Combined startup fetch (parallel) — 204 §8.2 --------
  const loadPresets = useCallback(async () => {
    setPresetsLoaded(false);
    setPresetError(null);
    let loaded: WeightNode[];
    try {
      loaded = await loadTree(userId);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setPresetError(message || "Failed to load saved rigs");
      setTree([]);
      setPresetsLoaded(true);
      setMode("wizard");
      setPath("new");
      logEvent("wizard.chooser_skipped", { reason: "fetch_error", error: message });
      logEvent("error", { context: "rod_tree_load", message });
      toast.error("Couldn't load saved rigs — starting fresh setup");
      return;
    }
    // 281: every live rig is offered; the tree has no water type.
    const count = allLineNodes(loaded).reduce((n, l) => n + l.rigs.length, 0);
    setTree(loaded);
    setPresetsLoaded(true);
    if (count === 0) {
      setMode("wizard");
      setPath("new");
      logEvent("wizard.chooser_skipped", { reason: "no_rigs" });
    } else {
      logEvent("wizard.chooser_shown", { count });
    }
  }, [userId]);

  // 205 §8.1 — renamed from presetFetchOnceRef. Consulted only by the mount
  // effect; goBack() always refetches unconditionally.
  const initialPresetFetchDoneRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      if (initialPresetFetchDoneRef.current) return;
      const [profileResult] = await Promise.all([
        supabase
          .from("user_profiles")
          .select(
            "default_rod_weight, default_rod_length_ft, default_line_profile, default_leader_id, default_keep_limit, stillwater_default_rod_weight, stillwater_default_line, river_default_rod_weight, river_default_line"
          )
          .eq("id", userId)
          .maybeSingle(),
        loadPresets(),
      ]);
      if (cancelled) return;
      initialPresetFetchDoneRef.current = true;

      const p = (profileResult.data || {}) as any;
      const wt = venueWaterType;
      const rw =
        (wt === "river" ? p.river_default_rod_weight : p.stillwater_default_rod_weight) ??
        p.default_rod_weight ??
        (wt === "river" ? 5 : 7);
      const profileLine =
        (wt === "river" ? p.river_default_line : p.stillwater_default_line) ??
        p.default_line_profile ??
        "Floating";
      const resolvedLine = linesForWeight(rw).includes(profileLine) ? profileLine : "Floating";
      // 205 §6 — surface silent overrides for telemetry.
      if (profileLine !== resolvedLine) {
        logEvent("wizard.profile_line_overridden", {
          saved: profileLine,
          weight: rw,
          fallback: resolvedLine,
        });
      }
      setState((s) => ({
        ...s,
        rodWeight: rw,
        rodLengthFt: p.default_rod_length_ft ?? null,
        lineProfile: resolvedLine,
        leaderId: p.default_leader_id ?? null,
      }));
      if (p.default_rod_length_ft) {
        setLengthInches(Math.round(p.default_rod_length_ft * 12));
      } else {
        setLengthInches(rodMedianInchesForWeight(rw));
      }
      if (p.default_keep_limit != null) setKeepLimit(String(p.default_keep_limit));
      setProfileLoaded(true);
    }
    loadAll();
    return () => { cancelled = true; };
  }, [userId, venueWaterType, loadPresets]);

  // When weight changes, ensure length is in-range and line is valid
  useEffect(() => {
    if (state.rodWeight == null) return;
    // 281: a picked rig keeps its own length and line, even ones the wizard would not offer.
    if (pickedRef.current) return;
    const opts = rodLengthInchesForWeight(state.rodWeight);
    if (lengthInches == null || !opts.includes(lengthInches)) {
      setLengthInches(rodMedianInchesForWeight(state.rodWeight));
    }
    if (state.lineProfile && !linesForWeight(state.rodWeight).includes(state.lineProfile)) {
      setState((s) => ({ ...s, lineProfile: "Floating" }));
    }
    // 205 §10.4 — lengthInches is intentionally excluded from deps. This
    // effect re-clamps the length when rod weight changes; including
    // lengthInches would create a feedback loop with setLengthInches above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rodWeight]);

  // Sync lengthInches → state.rodLengthFt
  useEffect(() => {
    if (lengthInches != null && !pickedRef.current) {
      setState((s) => ({ ...s, rodLengthFt: Math.round(inchesToFt(lengthInches) * 100) / 100 }));
    }
  }, [lengthInches]);

  const phaseIdx = PHASES.indexOf(phase);

  useEffect(() => {
    if (mode === "wizard") logEvent("wizard.phase_enter", { phase, rodSubStep });
  }, [phase, rodSubStep, mode]);

  // 205 §7 — snapshot path so cleanup logs the same value as mount, and add
  // path to deps. Mode transitions (choose → wizard) cleanly fire mount then
  // unmount; we accept the small double-event noise on the transition tick.
  useEffect(() => {
    if (mode !== "wizard") return;
    const pathSnapshot = path;
    logEvent("wizard.mounted", { path: pathSnapshot });
    return () => logEvent("wizard.unmounted", { path: pathSnapshot });
  }, [mode, path]);

  useEffect(() => {
    if (mode !== "choose") return;
    logEvent("wizard.chooser_mounted", null);
    return () => logEvent("wizard.chooser_unmounted", null);
  }, [mode]);

  // 205 §3 — derive landing phase from rod state so partial presets land
  // users on the first incomplete step rather than always on flies.
  function firstIncompletePhase(rod: RodSetupState): Phase {
    if (rod.rodWeight == null || rod.rodLengthFt == null) return "rod";
    if (!rod.lineProfile) return "line";
    // 281: a saved rig is complete as saved (leader and style may be unset); only flies are missing.
    if (pickedRef.current) return "flies";
    if (!rod.leaderId) return "leader";
    if (!rod.style) return "style";
    if (rod.flyCount == null) return "droppers";
    return "flies";
  }

  function applyPreset(rod: RodSetupState, hasFlies: boolean) {
    setState((s) => ({
      ...s,
      ...rod,
      flyCount: (rod.flyCount as any) ?? 2,
      flies: rod.flies ?? {},
    }));
    if (rod.rodLengthFt) {
      setLengthInches(Math.round(rod.rodLengthFt * 12));
    } else if (rod.rodWeight != null) {
      setLengthInches(rodMedianInchesForWeight(rod.rodWeight));
    } else {
      setLengthInches(null);
    }
    logEvent("wizard.preset_applied", { hasFlies, rodWeight: rod.rodWeight, line: rod.lineProfile });
    const target = firstIncompletePhase(rod);
    setPhase(target);
    logEvent("wizard.preset_applied_to_phase", { target });
    // 205 §10.1 — drop the rAF wrapper; React 18 already batches the setState above.
    toast.success("Rig applied — pick your flies");
  }

  // -------- Per-phase Next-enabled rules --------
  const canAdvance = (() => {
    switch (phase) {
      case "rod":
        if (rodSubStep === "weight") return state.rodWeight != null;
        return state.rodLengthFt != null;
      case "line": return !!state.lineProfile;
      case "leader": return true;
      case "style": return true;
      case "droppers": return state.flyCount >= 1;
      case "flies": {
        const positions = positionsForFlyCount(state.flyCount);
        return positions.every((pos) => state.flies[pos]?.name);
      }
    }
  })();

  function goNext() {
    if (phase === "rod" && rodSubStep === "weight") {
      setRodSubStep("length");
      return;
    }
    const next = PHASES[phaseIdx + 1];
    if (next) {
      setPhase(next);
      if (next === "rod") setRodSubStep("weight");
    }
  }

  function goBack() {
    if (phase === "rod" && rodSubStep === "length") {
      setRodSubStep("weight");
      return;
    }
    const prev = PHASES[phaseIdx - 1];
    if (prev) {
      setPhase(prev);
      if (prev === "rod") setRodSubStep("length");
    } else {
      // First phase. If saved rigs exist, drop back to chooser & refetch.
      if (rigCount > 0) {
        pickedRef.current = null;
        setMode("choose");
        setPath("new");
        setState(EMPTY_ROD_SETUP);
        setLengthInches(null);
        setPhase("rod");
        setRodSubStep("weight");
        // 205 §8.1 — goBack always refetches; another tab may have changed
        // the user's presets. We don't consult initialPresetFetchDoneRef here
        // on purpose.
        void loadPresets();
      } else {
        onCancel();
      }
    }
  }

  async function handleStart() {
    if (commitInFlightRef.current) return;
    // 205 §4.3 — profileLoaded gate now lives at the render layer; reaching
    // this handler implies ready === true. Defensive guard kept as cheap noise.
    // 204 §2 — existing-rig path: skip the dialog to avoid duplicate-rig spam.
    // 281: still the picked rig only if the rod, line, leader, fly count and style are unchanged.
    const picked = pickedRef.current;
    if (picked && !(sameLine(picked.line, state) && sameRig(picked.rig, state))) {
      pickedRef.current = null;
      logEvent("wizard.picked_rig_edited", { rig_id: picked.rig.id });
    }
    if (pickedRef.current) {
      logEvent("wizard.save_prompt_skipped", { reason: "existing_path" });
      void doCommit(null);
      return;
    }
    const defaultName = `${state.style ?? "Rig"} · ${state.flyCount}-fly · ${state.lineProfile ?? ""}`.trim();
    setSavePromptName(defaultName);
    setSavePromptIncludeFlies(false);
    dialogDispositionRef.current = null;
    setSavePromptOpen(true);
    logEvent("wizard.save_prompt_shown", {
      rod_weight: state.rodWeight,
      fly_count: state.flyCount,
      style: state.style,
      line: state.lineProfile,
      existing_preset_count: rigCount,
      path,
    });
  }

  async function doCommit(savePreset: { name: string; includeFlies: boolean } | null) {
    if (commitInFlightRef.current) return;
    commitInFlightRef.current = true;
    setCommitting(true);
    const payload = buildCommitPayload({
      state, path, skipped_wizard: false, saved_preset: !!savePreset,
    });
    logEvent("wizard.commit_started", payload);
    try {
      await onComplete({
        rod: state,
        keepLimit: keepLimit != null ? parseInt(keepLimit, 10) : null,
        savePreset,
        anglerLineId: pickedRef.current?.line.id ?? null,
        anglerRigId: pickedRef.current?.rig.id ?? null,
      });
      logEvent("wizard.commit_succeeded", payload);
    } catch (e) {
      // 205 §1.2 — reset refs so the user can retry. Don't reset on success
      // (the wizard unmounts immediately after a successful commit).
      commitInFlightRef.current = false;
      logEvent("wizard.commit_failed", {
        ...payload,
        error: e instanceof Error ? e.message : String(e),
      });
      toast.error("Couldn't start session — please try again");
      throw e;
    } finally {
      setCommitting(false);
      // 205 §8.2 — ensure the next dialog open starts from a clean slate.
      dialogDispositionRef.current = null;
    }
  }

  // Chooser handlers ----------------------------------------------------

  async function handlePickExisting(line: TreeLine, rig: TreeRig) {
    if (commitInFlightRef.current) return;
    setPath("existing");
    try {
      await markRigUsed(rig.id);
    } catch (e) {
      // Shown and logged; the rig can still be fished.
      const message = e instanceof Error ? e.message : String(e);
      logEvent("error", { context: "rig_mark_used", rig_id: rig.id, message });
      toast.error(message);
    }
    const rod = rigToSetup(line, rig);
    const hasFlies = isPresetComplete(rod);

    logEvent("wizard.chooser_picked_existing", {
      rig_id: rig.id,
      line_id: line.id,
      had_flies: hasFlies,
      skipped_wizard: hasFlies,
      path: "existing",
    });

    if (hasFlies) {
      if (commitInFlightRef.current) return;
      commitInFlightRef.current = true;
      setCommitting(true);
      const payload = buildCommitPayload({
        state: rod, path: "existing", skipped_wizard: true, saved_preset: false,
      });
      logEvent("wizard.commit_started", payload);
      try {
        await onComplete({
          rod,
          keepLimit: keepLimit != null ? parseInt(keepLimit, 10) : null,
          savePreset: null,
          anglerLineId: line.id,
          anglerRigId: rig.id,
        });
        logEvent("wizard.commit_succeeded", payload);
      } catch (e) {
        commitInFlightRef.current = false;
        logEvent("wizard.commit_failed", {
          ...payload,
          error: e instanceof Error ? e.message : String(e),
        });
        toast.error("Couldn't start session — please try again");
        throw e;
      } finally {
        setCommitting(false);
      }
      return;
    }

    // Some flies missing → everything else filled, choose the flies in the wizard.
    pickedRef.current = { line, rig };
    applyPreset(rod, false);
    setMode("wizard");
  }

  function handleChooserCancel() {
    logEvent("wizard.chooser_cancelled", { existing_count: rigCount });
    onCancel();
  }

  // -------- Rendering helpers --------
  const lengthOptionsInches = useMemo(() => {
    if (state.rodWeight == null) return [];
    return rodLengthInchesForWeight(state.rodWeight);
  }, [state.rodWeight]);

  // 205 §4.1 — combined readiness gate.
  const ready = profileLoaded && presetsLoaded;

  return (
    <div className="space-y-4">
      {!ready && (
        <div className="space-y-6 py-8 flex flex-col items-center">
          <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
          <p className="text-sm text-muted-foreground">
            {!profileLoaded && !presetsLoaded
              ? "Loading your profile and saved rigs…"
              : !profileLoaded
              ? "Loading your profile…"
              : "Loading your saved rigs…"}
          </p>
        </div>
      )}

      {ready && mode === "choose" && (
        <ChooserView
          tree={tree}
          busy={committing}
          onCancel={handleChooserCancel}
          onPickExisting={handlePickExisting}
          onPickNew={() => {
            setPath("new");
            setMode("wizard");
            pickedRef.current = null;
            logEvent("wizard.chooser_picked_new", { existing_count: rigCount });
          }}
        />
      )}

      {ready && mode === "wizard" && (
        <>
          {/* Header */}
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={goBack}>
              <ArrowLeft className="h-4 w-4 mr-1" /> Back
            </Button>
            <div className="text-xs font-medium text-muted-foreground" aria-current="step">
              {phaseIdx + 1}/{PHASES.length} · {PHASE_LABEL[phase]}
            </div>
            <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
          </div>

          {/* RigSoFar */}
          <RigSoFarCard state={state} />

          {/* Phase body */}
          <div className="min-h-[220px]">
            {phase === "rod" && rodSubStep === "weight" && (
              <RodWeightStep
                value={state.rodWeight}
                onChange={(v) => { pickedRef.current = null; setState((s) => ({ ...s, rodWeight: v })); }}
              />
            )}
            {phase === "rod" && rodSubStep === "length" && state.rodWeight != null && (
              <RodLengthStep
                options={lengthOptionsInches}
                valueInches={lengthInches}
                unit={lengthUnit}
                onUnitChange={setLengthUnit}
                onChange={(v) => { pickedRef.current = null; setLengthInches(v); }}
              />
            )}

            {phase === "line" && state.rodWeight != null && (
              <LineStep
                options={linesForWeight(state.rodWeight)}
                value={state.lineProfile}
                onChange={(v) => setState((s) => ({ ...s, lineProfile: v }))}
              />
            )}

            {phase === "leader" && (
              <LeaderPicker
                value={leaderValueFromState(state)}
                onChange={(v) => setState((s) => ({
                  ...s,
                  leaderId: v.leader_id ?? null,
                  leaderMaterial: (v.material as any) ?? null,
                  leaderLengthFt: v.length_ft ?? null,
                  leaderStrengthLb: v.strength_lb ?? null,
                }))}
                prefillUserId={userId}
              />
            )}

            {phase === "style" && (
              <StyleStep
                value={state.style}
                onChange={(v) => setState((s) => ({ ...s, style: v }))}
              />
            )}

            {phase === "droppers" && (
              <DroppersStep
                value={state.flyCount}
                onChange={(v) => setState((s) => ({ ...s, flyCount: v as any, flies: trimFlies(s.flies, v) }))}
              />
            )}

            {phase === "flies" && (
              <FliesStep
                flyCount={state.flyCount}
                flies={state.flies}
                onPick={(pos) => setFlyPickerPos(pos)}
              />
            )}
          </div>

          {/* Footer */}
          <div className="pt-2">
            {phase === "flies" ? (
              <Button
                onClick={handleStart}
                disabled={!canAdvance || committing}
                className="w-full min-h-[48px] text-base font-medium"
              >
                {committing ? "Starting…" : "Start fishing"}
              </Button>
            ) : (
              <div className="flex gap-2">
                {phase === "style" && (
                  <Button variant="ghost" onClick={goNext} className="flex-1 min-h-[44px]">
                    Skip
                  </Button>
                )}
                <Button
                  onClick={goNext}
                  disabled={!canAdvance}
                  className="flex-1 min-h-[48px] text-base"
                >
                  Next
                </Button>
              </div>
            )}
          </div>

          {/* Fly picker sheet */}
          <Sheet open={flyPickerPos != null} onOpenChange={(o) => !o && setFlyPickerPos(null)}>
            <SheetContent side="bottom" className="h-[85vh] overflow-y-auto">
              <SheetHeader>
                <SheetTitle>{flyPickerPos ? positionLabel(flyPickerPos) : "Pick a fly"}</SheetTitle>
              </SheetHeader>
              <div className="mt-4">
                {flyPickerPos && (
                  <FlyPicker
                    value={state.flies[flyPickerPos]?.name ?? null}
                    currentStyle={state.style}
                    currentLine={state.lineProfile}
                    venueName={venueName}
                    onChange={(res) => {
                      setState((s) => ({
                        ...s,
                        flies: { ...s.flies, [flyPickerPos]: { name: res.pattern, size: res.size } },
                      }));
                      setFlyPickerPos(null);
                    }}
                  />
                )}
              </div>
            </SheetContent>
          </Sheet>

          <SaveRigPromptDialog
            open={savePromptOpen}
            onOpenChange={(open) => {
              setSavePromptOpen(open);
              if (open) return;
              if (dialogDispositionRef.current === null) {
                dialogDispositionRef.current = "skip";
                logEvent("wizard.save_prompt_dismissed", { reason: "outside_click" });
                void doCommit(null);
              }
            }}
            name={savePromptName}
            onNameChange={setSavePromptName}
            includeFlies={savePromptIncludeFlies}
            onIncludeFliesChange={setSavePromptIncludeFlies}
            onSkip={() => {
              if (dialogDispositionRef.current !== null) return;
              dialogDispositionRef.current = "skip";
              setSavePromptOpen(false);
              logEvent("wizard.save_prompt_dismissed", { reason: "skip" });
              void doCommit(null);
            }}
            onSave={() => {
              if (dialogDispositionRef.current !== null) return;
              dialogDispositionRef.current = "save";
              const name = savePromptName.trim() || `${state.style ?? "Rig"} · ${state.flyCount}-fly · ${state.lineProfile ?? ""}`.trim();
              setSavePromptOpen(false);
              logEvent("wizard.save_prompt_accepted", {
                name,
                include_flies: savePromptIncludeFlies,
              });
              void doCommit({ name, includeFlies: savePromptIncludeFlies });
            }}
          />
        </>
      )}
    </div>
  );
}

// ---------- Helpers ----------

function leaderValueFromState(s: RodSetupState): LeaderValue {
  return {
    ...EMPTY_LEADER,
    leader_id: s.leaderId,
    material: s.leaderMaterial as any,
    length_ft: s.leaderLengthFt,
    strength_lb: s.leaderStrengthLb,
  };
}

function trimFlies(flies: RodSetupState["flies"], newCount: number): RodSetupState["flies"] {
  const allowed = new Set(positionsForFlyCount(newCount));
  const out: RodSetupState["flies"] = {};
  (Object.entries(flies) as [FlyPosition, any][]).forEach(([k, v]) => {
    if (allowed.has(k)) out[k] = v;
  });
  return out;
}

// Step components live in ./wizardSteps
