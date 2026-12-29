import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
const read=(p:string)=>readFileSync(p,"utf8");
it("320 removes third party font/icon sources and raw report excerpts",()=>{
  for (const p of ["src/index.css","src/styles/tokens.css","src/components/FishingMap.tsx"]) { expect(read(p)).not.toContain("fonts.googleapis.com");expect(read(p)).not.toContain("unpkg.com"); }
  expect(read("src/pages/VenueDetail.tsx")).not.toContain("get_recent_venue_reports");
  expect(read("src/pages/Settings.tsx")).not.toContain("Sell or share your location data");
});
it("320 preview returns before any outreach insert and hides objectors points",()=>{
  const s=read("supabase/functions/send-venue-report/index.ts");
  expect(s.indexOf('status: "preview"')).toBeGreaterThan(-1);
  // Typed-address suggestions are deliberately unchanged but preview never enters that path.
  expect(s).toContain('if (preview === true || !email_override) return');
  expect(s.indexOf('status: "preview"')).toBeLessThan(s.indexOf('// 5. Per-user limit'));
  expect(read("supabase/functions/get-venue-advice/index.ts")).toContain("points_hidden");
});
