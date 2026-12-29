import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { composeVenueReport } from "./compose.ts";
Deno.test("report composition preserves three catches, top fly and two species", () => {
  const result = composeVenueReport({displayName:"Angler",venueName:"Water",sessionDate:"2026-12-16",durationMinutes:90,catches:[{species:"Brown Trout",flies_on_cast:[{pattern:"Diawl Bach"}]},{species:"Rainbow Trout",flies_on_cast:[{pattern:"Diawl Bach"}]},{species:"Brown Trout",flies_on_cast:[{pattern:"Diawl Bach"}]}]});
  assertEquals(result.subject,"Fishing report from Water — 2026-12-16");
  for (const text of ["Fish caught: 3","Top fly: Diawl Bach","Species: Brown Trout, Rainbow Trout"]) assertStringIncludes(result.body,text);
});
Deno.test("report display name is one line and at most sixty characters", () => {
  const result=composeVenueReport({displayName:"N".repeat(300)+"\nsecret",venueName:"Water",sessionDate:"2026-12-16",durationMinutes:null,catches:[]});
  assertStringIncludes(result.body,"N".repeat(60)+" recently fished"); assertEquals(result.body.includes("N".repeat(61)),false);
});
