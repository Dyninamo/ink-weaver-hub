// Prompt 309 — the plan engine against master's cases.
// Run: deno test --allow-read supabase/functions/_shared/plan_engine.test.ts
// plan_engine.ts, the cases file and the plan file are master's and are never edited here.
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { dayPlan, type PlanDoc, type PlanFacts, type PlanDay } from "./plan_engine.ts";
import { KIND_DEFAULTS, SEASON_BUCKETS } from "./plan_venue.ts";

const read = async (name: string) => JSON.parse(await Deno.readTextFile(new URL(name, import.meta.url)));

Deno.test("dayPlan matches every case from master", async () => {
  const plans = await read("./plan_engine_plans.json") as PlanDoc;
  const cases = (await read("./plan_engine_cases.json")).cases as Array<{ name: string; facts: PlanFacts; date: string; expect: unknown }>;
  const bad: string[] = [];
  let passed = 0;
  for (const c of cases) {
    try { assertEquals(dayPlan(plans, c.facts, c.date), c.expect); passed++; }
    catch (e) { if (bad.length < 3) bad.push(`${c.name}: ${(e as Error).message.slice(0, 600)}`); }
  }
  console.log(`plan engine: ${passed} / ${cases.length}`);
  if (passed !== cases.length) throw new Error(`${cases.length - passed} mismatches, first:\n${bad.join("\n")}`);
  if (cases.length !== 81) throw new Error(`expected 81 cases, file has ${cases.length}`);
});

Deno.test("dayPlan matches all 162 master day-state cases", async () => {
  const plans = await read("./plan_engine_plans.json") as PlanDoc;
  const cases = (await read("./plan_engine_day_cases.json")).cases as Array<{ name: string; facts: PlanFacts; date: string; day: PlanDay; expect: unknown }>;
  assertEquals(cases.length, 162);
  for (const c of cases) assertEquals(dayPlan(plans, c.facts, c.date, c.day), c.expect, c.name);
});

Deno.test("the buckets and default hours in plan_venue.ts are the plan file's", async () => {
  const plans = await read("./plan_engine_plans.json");
  assertEquals(SEASON_BUCKETS, plans.season_buckets);
  const fileDefaults: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(plans.kind_defaults as Record<string, { assume_open?: string | null; assume_close?: string | null }>)) {
    if (!k.startsWith("_")) fileDefaults[k] = { assume_open: v.assume_open ?? null, assume_close: v.assume_close ?? null };
  }
  assertEquals(KIND_DEFAULTS, fileDefaults);
});
