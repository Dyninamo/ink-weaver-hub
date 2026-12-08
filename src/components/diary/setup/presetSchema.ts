import { positionsForFlyCount, type RodSetupState, type FlyPosition } from "./vocabulary";

/** Validates that every fly position implied by flyCount is populated. */
export function isPresetComplete(rod: Pick<RodSetupState, "flyCount" | "flies">): boolean {
  return positionsForFlyCount(rod.flyCount as number).every(
    (pos: FlyPosition) => !!(rod.flies as any)?.[pos]?.name
  );
}

/** Single source of truth for wizard.commit telemetry payload. */
export function buildCommitPayload(args: {
  state: RodSetupState;
  path: "existing" | "new";
  skipped_wizard: boolean;
  saved_preset: boolean;
}) {
  return {
    rod_weight: args.state.rodWeight,
    rod_length_ft: args.state.rodLengthFt,
    line: args.state.lineProfile,
    style: args.state.style,
    fly_count: args.state.flyCount,
    saved_preset: args.saved_preset,
    path: args.path,
    skipped_wizard: args.skipped_wizard,
  };
}

// 205 §10.6 — re-export so downstream code can import WizardCommit from the
// schema module without pulling in the whole wizard component.
export type { WizardCommit } from "./SetupWizard";
