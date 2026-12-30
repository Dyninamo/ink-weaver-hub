// 312: the card's sections, headings and order (docs/ADVICE_SCREEN_SPEC.md section 4).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import AdviceCard, { GHILLIE_UNAVAILABLE } from "./AdviceCard";
import fixture from "@/lib/shared/fixtures/get_venue_advice_grafham_20261213.json";
import type { VenueAdviceResponse } from "@/services/adviceService";

const grafham = fixture as unknown as VenueAdviceResponse;
function renderToStaticMarkup(element: ReactElement, riverWithBeats = false): string {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const id = element.props.advice?.venue?.venue_id;
  client.setQueryData(["whole-river-beats", id], riverWithBeats);
  return renderMarkup(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}
const headings = (html: string): string[] =>
  [...html.matchAll(/<h2 data-advice-heading[^>]*>(.*?)<\/h2>/g)].map((m) => m[1].replace(/&#x27;/g, "'"));
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const FULL_ORDER = [
  "Ghillie says", "Fishery rules", "Conditions", "River conditions", "Read of the day", "Tactical plan",
  "Top flies for December", "Where to fish today", "Hatches in December", "December on this water type",
  "Venue notes", "Anglers' diaries here",
];

describe("AdviceCard", () => {
  it("shows the whole-river note under safety only for a river with beats", () => {
    const advice = { ...grafham, venue: { venue_id: "R", name: "Upper Wye" }, safety_lines: [{ id: "wind", kind: "warning", title: "Strong wind", text: "Take care." }] } as VenueAdviceResponse;
    const note = "Advice for the Upper Wye as a whole. Pick a beat for its own rules and season.";
    const html = renderToStaticMarkup(<AdviceCard advice={advice} />, true);
    expect(text(html)).toContain(note);
    expect(html.indexOf("Take care.")).toBeLessThan(html.indexOf(note));
    expect(html.indexOf(note)).toBeLessThan(html.indexOf("<header>"));
    expect(text(renderToStaticMarkup(<AdviceCard advice={advice} />))).not.toContain(note);
  });
  it("renders the recorded Grafham answer in the spec's order and leaves empty sections out", () => {
    const html = renderToStaticMarkup(
      <AdviceCard advice={grafham} ghillie={{ status: "ok", narrative: "Fish deep.", chips: [], confidence: "high" }} dateNote="Showing Sunday 13 December." />,
    );
    // The recording has no rules line, river readings or month narrative.
    expect(headings(html)).toEqual([
      "Ghillie says", "Conditions", "Read of the day", "Tactical plan", "Top flies for December",
      "Where to fish today", "Hatches in December", "Venue notes", "Anglers' diaries here",
    ]);
    const t = text(html);
    expect(t).toContain("Grafham Water");
    expect(t).toContain("Sunday 13 December · Large reservoir");
    expect(t).toContain("Showing Sunday 13 December.");
    expect(t).toContain("5.9 to 9.9 °C (mean 7.9 °C)");
    expect(t).toContain("11 mph, up to 13 mph, from W");
    expect(t).toContain("08:02 to 15:48");
    expect(t).toContain("Weather data from MET Norway");
    expect(t).toContain("07:21 - 10:55");
    expect(t).toContain("check opening hours");
    expect(t).toContain("STRONG");
    expect(t).toContain("Venue-specific advice · 438 reports · score 81.2 · data from 11 Dec 2026");
    expect(t).not.toContain("stillwater_large");
  });

  it("shows at most 12 flies, 10 spots and 6 notes", () => {
    const many = {
      ...grafham,
      venue_flies: Array.from({ length: 20 }, (_, i) => ({ n: `Fly${i + 1}x` })),
      top_spots: Array.from({ length: 12 }, (_, i) => ({ name: `Spot${i + 1}x` })),
      venue_tips: Array.from({ length: 9 }, (_, i) => ({ title: `Tip${i + 1}x`, content: "c" })),
    } as VenueAdviceResponse;
    const t = text(renderToStaticMarkup(<AdviceCard advice={many} />));
    expect(t).toContain("Fly12x");
    expect(t).not.toContain("Fly13x");
    expect(t).toContain("Spot10x");
    expect(t).not.toContain("Spot11x");
    expect(t).toContain("Tip6x");
    expect(t).not.toContain("Tip7x");
  });

  it("puts every section in the spec's order when all have content", () => {
    const full = {
      ...grafham,
      rules_line: "Fly only. Barbless hooks.",
      monthly_narrative: "Short days and cold water.",
      river_conditions: { level: { latest: 0.41, unit: "m", trend: "steady" }, recent_rain_mm_7d: 12, forecast_rain_mm_ahead: 3, state_label: "Normal" },
    } as VenueAdviceResponse;
    const html = renderToStaticMarkup(<AdviceCard advice={full} ghillie={{ status: "failed" }} />);
    expect(headings(html)).toEqual(FULL_ORDER);
    expect(GHILLIE_UNAVAILABLE).toBe("The Ghillie's written answer is not available right now.");
    expect(text(html)).toContain(GHILLIE_UNAVAILABLE);
  });

  it("shows a closed water's message and no plan or fly sections", () => {
    const closed = {
      venue: { venue_id: "X", name: "River Example" }, date: "2026-12-13", plan_kind: "river_chalk",
      season_status: { open: false, reopens: "2027-03-22" }, plan_message: "Closed until 22 March.",
      tactical_plan: [], venue_flies: [], rules_line: "Dry fly only.",
    } as VenueAdviceResponse;
    const html = renderToStaticMarkup(<AdviceCard advice={closed} />);
    expect(headings(html)).toEqual(["Fishery rules"]);
    expect(text(html)).toContain("Closed until 22 March.");
  });

  it("shows only rules and venue notes on a closed card even with full content", () => {
    const closed = { ...grafham, season_status: { open: false, reopens: "2027-03-22" }, rules_line: "Dry fly only.", plan_message: "Closed until 22 March.", forecast_available: false, forecast_note: "No forecast today.", river_conditions: { state_label: "Normal" } } as VenueAdviceResponse;
    const html = renderToStaticMarkup(<AdviceCard advice={closed} ghillie={{ status: "ok", narrative: "Fish deep." }} forecast={<p>Forecast list</p>} />);
    expect(headings(html)).toEqual(["Fishery rules", "Venue notes"]);
    expect(text(html)).toContain("Closed until 22 March.");
    expect(text(html)).not.toContain("No forecast today.");
    expect(text(html)).not.toContain("Forecast list");
    expect(text(html)).not.toContain("438 reports");
    expect(html).not.toContain("data-advice-fly");
  });

  it("does not print zero reports", () => {
    expect(text(renderToStaticMarkup(<AdviceCard advice={{ ...grafham, n_reports: 0 }} />))).not.toContain("0 reports");
  });

  it("shows the rain estimate note for a known rain band", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={{ ...grafham, river_conditions: { band_source: "rain", band: "high", state_label: "High" } }} />);
    expect(text(html)).toContain("Estimated from rain; no gauge record here.");
  });

  it.each(["unknown", "gauge"])("does not show the estimate note for %s", (value) => {
    const river = value === "unknown" ? { band_source: "rain" as const, band: "unknown" } : { band_source: "gauge" as const, band: "high" };
    expect(text(renderToStaticMarkup(<AdviceCard advice={{ ...grafham, river_conditions: river }} />))).not.toContain("Estimated from rain; no gauge record here.");
  });

  it("shows the diary section even with null detail", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={{ ...grafham, diary_detail: null }} />);
    expect(headings(html)).toContain("Anglers' diaries here");
    expect(text(html)).toContain("Not enough diaries here yet: no angler has shared a catch at this water.");
  });

  it("shows fly scores and singular/plural venue atoms only when supplied", () => {
    const advice = { ...grafham, venue_flies: [{ n: "Fly A", s: 210.8, o: 43 }, { n: "Fly B", s: 2, o: 1 }, { n: "Fly C", o: 9 }] };
    const t = text(renderToStaticMarkup(<AdviceCard advice={advice} />));
    expect(t).toContain("score 210.8 · 43 venue atoms");
    expect(t).toContain("score 2.0 · 1 venue atom");
    expect(t).not.toContain("9 venue atoms");
  });

  // 313: the house look (spec section 6).
  it("is one card with the gild left border, ranks flies 01, 02 and colours the rating pill", () => {
    const html = renderToStaticMarkup(
      <AdviceCard advice={grafham} ghillie={{ status: "ok", narrative: "Fish deep.", chips: [], confidence: "high" }} />,
    );
    expect(html.match(/data-advice-card/g)).toHaveLength(1);
    expect(html.startsWith("<div")).toBe(true);
    const root = html.slice(0, html.indexOf(">") + 1);
    expect(root).toContain('data-testid="advice-card"');
    expect(root).toContain("border-left:3px solid var(--gild-500)");
    expect(root).toContain("background:var(--paper-50)");
    // No shadcn Card per section.
    expect(html).not.toContain("shadow-sm");
    const firstFly = text(html.slice(html.indexOf(">", html.indexOf("data-advice-fly")) + 1)).trim();
    expect(firstFly.startsWith("01 Booby STRONG")).toBe(true);
    const pill = html.match(/<span data-advice-rating[^>]*>STRONG<\/span>/)?.[0] ?? "";
    expect(pill).toContain("background:#4A6741");
    expect(text(html)).toContain(
      "CANONICAL = master-curated · STRONG = 10+ videos, recent · MEDIUM = moderate · EMERGING/ANECDOTAL = thin signal.",
    );
    expect(html).toContain('<span class="not-italic font-bold" style="color:#E8788A">CANONICAL</span>');
    expect(html).toContain('<span class="not-italic font-bold" style="color:#4A6741">STRONG</span>');
  });
});

it("objectors see the hidden-points explanation and no shared map", () => {
  const a = { ...grafham, diary_detail: { points: [], points_hidden: "objected", month_points: 0, month_flies: [], depth_retrieve: [], catch_times: [], best_hours: null, n_catches: 3, n_sessions: 2 } } as VenueAdviceResponse;
  const html = text(renderToStaticMarkup(<AdviceCard advice={a} />));
  expect(html).toContain("Other anglers' catch points are hidden while you object to sharing your catches.");
});

// 333: safety is never cut or hidden behind another section.
describe("safety-first advice", () => {
  it("keeps every safety line above the date and shows the species note", () => {
    const safety_lines = Array.from({ length: 7 }, (_, i) => ({ id: `line${i}`, kind: "warning" as const, title: `Warning${i}`, text: `Safety${i}` }));
    const html = renderToStaticMarkup(<AdviceCard advice={{ ...grafham, safety_lines, species_note: { id: "trout_only", text: "Trout-only advice" } }} />);
    for (const line of safety_lines) expect(text(html)).toContain(line.text);
    expect(html.indexOf("Safety6")).toBeLessThan(html.indexOf("<header>"));
    expect(text(html)).toContain("Trout-only advice");
  });
  it("shows the stop message where an empty plan would be", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={{ ...grafham, tactical_plan: [], plan_message: "River in flood" }} />);
    expect(text(html)).toContain("River in flood");
  });
  it("shows migratory-only wording without a plain closed label or safety lines", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={{ ...grafham, season_status: "migratory_only", tactical_plan: [], plan_message: "The salmon season is open; advice for it is on its way.", safety_lines: [{ id: "boats_off", kind: "stop", title: "Boats off", text: "Do not boat" }] }} />);
    expect(text(html)).toContain("The salmon season is open");
    expect(text(html)).not.toContain("Closed");
    expect(text(html)).not.toContain("Do not boat");
  });
});

// 336: additive day-plan fields preserve older saved cards.
describe("day-dependent tactical plan", () => {
  it("shows every dropped reason and the hard/good notes, but none for fair/null", () => {
    const base = grafham.tactical_plan![0];
    const advice = { ...grafham, tactical_plan: ["hard", "good", "fair", null].map((expect, i) => ({...base, label:`Row ${i}`,expect})),
      plan_dropped: [{slot:1,label:"Dapping",variant:"calm",reason:"There is not enough wind for dapping."},{slot:2,label:"Boat",variant:"gale",reason:"Stay on the bank today."}] };
    const html = renderToStaticMarkup(<AdviceCard advice={advice} />);
    const t = text(html);
    expect(t).toContain("A hard day for this: keep at it or try the next row.");
    expect(t).toContain("Conditions suit this today.");
    expect(t).toContain("Not today: There is not enough wind for dapping.");
    expect(t).toContain("Not today: Stay on the bank today.");
    expect(html.indexOf("Row 0")).toBeLessThan(html.indexOf("A hard day for this"));
    expect(html.indexOf("Row 3")).toBeLessThan(html.indexOf("Not today:"));
    expect(t.match(/Conditions suit this today\./g)).toHaveLength(1);
    expect(t.match(/A hard day for this:/g)).toHaveLength(1);
  });
  it("shows dropped reasons even with no remaining rows or plan message", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={{...grafham,tactical_plan:[],plan_message:null,plan_dropped:[{slot:0,label:"Dapping",variant:"calm",reason:"Too calm for dapping."}]}} />);
    expect(headings(html)).toContain("Tactical plan");
    expect(text(html)).toContain("Not today: Too calm for dapping.");
  });
  it("adds nothing to older answers and hides dropped reasons on closed waters", () => {
    const t = text(renderToStaticMarkup(<AdviceCard advice={grafham} />));
    expect(t).not.toContain("Not today:");
    expect(t).not.toContain("Conditions suit this today.");
    expect(t).not.toContain("A hard day for this:");
    const html = renderToStaticMarkup(<AdviceCard advice={{...grafham,season_status:"closed",plan_dropped:[{slot:0,label:"Dapping",variant:"calm",reason:"Too calm for dapping."}]}} />);
    expect(text(html)).not.toContain("Not today:");
  });
});

// 341: the flies dressed for the day.
describe("flies for the day", () => {
  const first = grafham.venue_flies![0].n;
  const advice = { ...grafham, flies_today: [{ name: first.toUpperCase(), size: "10-12", weight: "tungsten", moved: 0 }], changed_today: ["Reason A", "Reason B", "Reason C", "Reason D"] } as VenueAdviceResponse;
  it("shows size and weight by the fly, and up to three reasons above the plan", () => {
    const html = renderToStaticMarkup(<AdviceCard advice={advice} />);
    const t = text(html);
    expect(t).toContain(`${first} size 10-12 · tungsten`);
    expect(t.match(/size 10-12/g)).toHaveLength(1);
    expect(t).toContain("Reason C");
    expect(t).not.toContain("Reason D");
    expect(headings(html).indexOf("Changed for today")).toBe(headings(html).indexOf("Tactical plan") - 1);
  });
  it("shows only what is known, and nothing on a closed water or an older answer", () => {
    const partial = { ...advice, flies_today: [{ name: first, size: null, weight: "brass", moved: 0 }] };
    const t = text(renderToStaticMarkup(<AdviceCard advice={partial} />));
    expect(t).toContain(`${first} brass`);
    expect(t).not.toContain("size ");
    expect(text(renderToStaticMarkup(<AdviceCard advice={{ ...advice, season_status: "closed" }} />))).not.toContain("Reason A");
    expect(text(renderToStaticMarkup(<AdviceCard advice={grafham} />))).not.toContain("Changed for today");
  });
});
