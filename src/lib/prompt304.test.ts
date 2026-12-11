import { describe, it, expect } from "vitest";
import { buildEmailHtml, shareUrl } from "../../supabase/functions/share-via-email/email_html";
import { escapeHtml, plainLine } from "../../supabase/functions/_shared/html";
import { buildSessionCard, CARD_MAX_BYTES } from "../../supabase/functions/create-share-link/card";

const APP = "https://app.itscatching.uk";
const report = (over: Record<string, unknown> = {}) => ({
  venue: "Grafham Water", date: "December 9, 2026",
  weather: { temperature: 8, windDirection: "SW", windSpeed: 12 },
  token: "tok123", ...over,
});

describe("304 A: share email HTML", () => {
  it("renders a venue of <b>x</b> as text", () => {
    const html = buildEmailHtml([report({ venue: "<b>x</b>" })], APP);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });
  it("escapes the date and weather values", () => {
    const html = buildEmailHtml([report({
      date: "<i>d</i>",
      weather: { temperature: "<u>1</u>", windDirection: '"><script>', windSpeed: "<s>" },
    })], APP);
    for (const bad of ["<i>d", "<u>1", "<script>", "<s>"]) expect(html).not.toContain(bad);
    expect(html).toContain("&lt;i&gt;d&lt;/i&gt;");
  });
  it("306 S7: carries no advice text and takes no message", () => {
    const html = buildEmailHtml([{ ...report(), advice: "SECRET ADVICE TEXT" } as never], APP);
    expect(html).not.toContain("SECRET ADVICE TEXT");
    expect(buildEmailHtml.length).toBe(2);
  });
  it("builds the link from the app address and the token only", () => {
    expect(shareUrl(APP, "abc")).toBe("https://app.itscatching.uk/share/abc");
    const html = buildEmailHtml([report({ token: 'x"><a href="http://evil' })], APP);
    expect(html).not.toContain('href="http://evil');
    expect(html).toContain(`href="${APP}/share/`);
  });
  it("escapes numbers passed as numbers", () => {
    expect(escapeHtml(12)).toBe("12");
    expect(escapeHtml(null)).toBe("");
  });
});

describe("304 B: names in the plain-text venue email", () => {
  it("keeps a name to one clean line", () => {
    expect(plainLine("Lake\r\nBcc: someone@example.com")).toBe("Lake Bcc: someone@example.com");
    expect(plainLine("<b>Bob</b>  O'Brien")).toBe("bBob/b O'Brien");
    expect(plainLine("x".repeat(500), 60)).toHaveLength(60);
  });
});

describe("304 D: shared session card", () => {
  const server = { display_name: "Lovable Test", venue_name: "Lovable Test Stillwater", session_date: "2026-12-09", n_fish: 2 };
  it("takes name, venue, date and fish count from the server, not the client", () => {
    const r = buildSessionCard(server, { display_name: "Someone Else", venue_name: "Fake", session_date: "1999-01-01", n_fish: 900 });
    expect(r.ok && r.card).toEqual({ display_name: "Lovable Test", venue_name: "Lovable Test Stillwater", session_date: "2026-12-09", n_fish: 2 });
  });
  it("keeps only the known keys and caps their length", () => {
    const r = buildSessionCard(server, { method: "m".repeat(5000), top_fly_1: "Diawl Bach", evil: "<script>", conditions_temp_c: 9.5, conditions_wind: 12 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.card).sort()).toEqual(["conditions_temp_c", "display_name", "method", "n_fish", "session_date", "top_fly_1", "venue_name"]);
    expect((r.card.method as string).length).toBe(120);
    expect(JSON.stringify(r.card).length).toBeLessThan(CARD_MAX_BYTES);
  });
  it("refuses a card over 4 KB", () => {
    const r = buildSessionCard({ ...server, venue_name: "v".repeat(5000) }, {});
    expect(r.ok).toBe(false);
  });
});

