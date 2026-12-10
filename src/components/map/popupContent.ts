// 307: map popups are built from DOM nodes with textContent, never from an
// HTML string. The values shown come from rows their owner can edit (a shared
// report's locations, a diary event's notes), so they are text, not markup.

export const LOCATION_TYPES = {
  hotSpot: { label: "Hot Spot", color: "hsl(var(--primary))" },
  goodArea: { label: "Good Area", color: "hsl(var(--accent))" },
  entryPoint: { label: "Entry Point", color: "hsl(var(--secondary))" },
} as const;

export type LocationTypeKey = keyof typeof LOCATION_TYPES;

/** The fixed type for a location; anything else counts as a hot spot. */
export function locationTypeKey(type: unknown): LocationTypeKey {
  return typeof type === "string" && Object.prototype.hasOwnProperty.call(LOCATION_TYPES, type)
    ? (type as LocationTypeKey)
    : "hotSpot";
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export function buildLocationPopup(
  loc: { name?: unknown; description?: unknown; type?: unknown },
  doc: Document = document,
): HTMLElement {
  const t = LOCATION_TYPES[locationTypeKey(loc.type)];

  const root = doc.createElement("div");
  root.className = "p-2";

  const h = doc.createElement("h3");
  h.className = "font-semibold text-base mb-1";
  h.textContent = asText(loc.name);
  root.appendChild(h);

  const p = doc.createElement("p");
  p.className = "text-sm text-muted-foreground mb-2";
  p.textContent = asText(loc.description);
  root.appendChild(p);

  const row = doc.createElement("div");
  row.className = "flex items-center gap-2 text-xs";
  const dot = doc.createElement("span");
  dot.className = "w-3 h-3 rounded-full";
  dot.style.backgroundColor = t.color;
  const label = doc.createElement("span");
  label.textContent = t.label;
  row.appendChild(dot);
  row.appendChild(label);
  root.appendChild(row);

  return root;
}

/** Popup for a diary event pin on the live session map. */
export function buildEventPopup(timeText: unknown, summary: unknown, doc: Document = document): HTMLElement {
  const root = doc.createElement("div");
  root.style.cssText = "padding:8px 12px;font-family:var(--font-family);";

  const time = doc.createElement("div");
  time.style.cssText =
    "font-size:11px;font-weight:600;color:var(--ink-500);text-transform:uppercase;letter-spacing:0.12em;";
  time.textContent = asText(timeText);
  root.appendChild(time);

  const text = doc.createElement("div");
  text.style.cssText = "font-size:14px;color:var(--ink-900);margin-top:2px;";
  text.textContent = asText(summary);
  root.appendChild(text);

  return root;
}
