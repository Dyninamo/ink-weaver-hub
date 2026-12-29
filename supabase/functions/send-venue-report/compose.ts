import { plainLine } from "../_shared/html.ts";
export function composeVenueReport(input: { displayName: string | null; venueName: string | null; sessionDate: string | null; durationMinutes: number | null; catches: Array<{ species?: string | null; flies_on_cast?: unknown }> }) {
  const catches = input.catches;
    const fishCount = catches.length;

    // Top fly
    const flyCounts: Record<string, number> = {};
    for (const c of catches) {
      const flies = c.flies_on_cast;
      if (Array.isArray(flies)) {
        for (const f of flies) {
          const name = typeof f === "string" ? f : f?.pattern;
          if (name) flyCounts[name] = (flyCounts[name] || 0) + 1;
        }
      }
    }
    const topFly =
      Object.entries(flyCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "N/A";

    // Species
    const speciesSet = new Set(
      catches.map((c: any) => c.species).filter(Boolean)
    );
    const species = speciesSet.size > 0 ? [...speciesSet].join(", ") : "N/A";

    // 304: names go into the subject and body as one clean line each (the email is plain text).
    const displayName = plainLine(input.displayName, 60) || "An angler";
    const venueName = plainLine(input.venueName, 120) || "your fishery";
    const sessionDate = plainLine(input.sessionDate, 20);

    // Format duration
    const dur = input.durationMinutes;
    const duration = dur
      ? `${Math.floor(dur / 60)}h ${dur % 60 > 0 ? `${dur % 60}m` : ""}`
      : "Not recorded";

    // 8. Compose email
    const subject = `Fishing report from ${venueName} — ${sessionDate}`;
    const body = `Hi,

${displayName} recently fished at ${venueName} and logged their session on It's Catching! Here's a quick summary:

Date: ${sessionDate}
Duration: ${duration}
Fish caught: ${fishCount}
Top fly: ${plainLine(topFly, 80)}
Species: ${plainLine(species, 160)}

It's Catching! is a fly fishing diary and intelligence platform used by anglers across the UK. We'd love to work with ${venueName} to provide your anglers with better insights and your fishery with anonymous catch-rate data.

Interested? Reply to this email to find out more.

Tight lines,
The It's Catching! Team

—
To stop receiving these emails, reply with "unsubscribe".`;

  return { subject, body };
}
