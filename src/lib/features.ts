export type FeatureState = "live" | "test" | "hidden";
export type FeatureGroup = "my_fishing" | "tackle" | "waters" | "safety" | "account";
export interface Feature { id: string; group: FeatureGroup; title: string; subtitle?: string; route: string | null; state: FeatureState }
export const GROUP_TITLES: Record<FeatureGroup, string> = {
  my_fishing: "My fishing", tackle: "Tackle", waters: "Waters",
  safety: "Safety and environment", account: "Account and settings",
};
export const GROUP_ORDER: FeatureGroup[] = ["my_fishing", "tackle", "waters", "safety", "account"];
const hidden = { route: null, state: "hidden" } as const;
export const FEATURES: Feature[] = [
  { id: "stats", group: "my_fishing", title: "Stats and personal bests", subtitle: "Season recap, figures, export", ...hidden },
  { id: "restore_photos", group: "my_fishing", title: "Restore photos", subtitle: "Put catch photos back on a new phone", ...hidden },
  { id: "fly_box", group: "tackle", title: "Fly box", subtitle: "The flies you carry", ...hidden },
  { id: "recipes", group: "tackle", title: "Fly recipes", subtitle: "How each fly is tied", ...hidden },
  { id: "rigs", group: "tackle", title: "Saved rigs", subtitle: "Manage saved rigs (rod + line + leader)", route: "/diary/settings/setups", state: "live" },
  { id: "alerts", group: "waters", title: "Followed waters and alerts", subtitle: "Waters you follow", ...hidden },
  { id: "tickets", group: "waters", title: "Day tickets", ...hidden },
  { id: "catch_returns", group: "waters", title: "Catch returns", ...hidden },
  { id: "live_share", group: "safety", title: "Share my position", ...hidden },
  { id: "pollution", group: "safety", title: "Report pollution", subtitle: "Pollution, fish kills, invasive species", ...hidden },
  { id: "settings", group: "account", title: "Settings and account", route: "/settings", state: "live" },
  { id: "delete_account", group: "account", title: "Delete account", route: "/delete-account", state: "live" },
];
/** live: every build; test: development builds only; hidden: nowhere. */
export const isOn = (state: FeatureState, dev: boolean): boolean => state === "live" || (state === "test" && dev);
export function featureOn(id: string, dev: boolean = import.meta.env.DEV): boolean {
  const f = FEATURES.find((x) => x.id === id);
  return !!f && isOn(f.state, dev);
}
/** The More tab: groups in order, each with the features this build shows that have a route; empty groups left out. */
export function moreGroups(dev: boolean = import.meta.env.DEV): { group: FeatureGroup; title: string; features: Feature[] }[] {
  return GROUP_ORDER
    .map((group) => ({ group, title: GROUP_TITLES[group], features: FEATURES.filter((f) => f.group === group && f.route !== null && isOn(f.state, dev)) }))
    .filter((g) => g.features.length > 0);
}
