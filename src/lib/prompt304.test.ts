import { describe, it, expect } from "vitest";
import { buildEmailHtml, shareUrl } from "../../supabase/functions/share-via-email/email_html";
import { escapeHtml, plainLine } from "../../supabase/functions/_shared/html";
import { buildSessionCard, CARD_MAX_BYTES } from "../../supabase/functions/create-share-link/card";
import {
  getOpenWeather, owmCacheKey, OWM_CACHE_MINUTES, type OwmDeps, type OwmCached,
} from "../../supabase/functions/_shared/openweather";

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

describe("304 F: OpenWeather cache and daily cap", () => {
  function fake(opts: { cached?: OwmCached | null; allow?: boolean; now?: number } = {}) {
    const calls = { fetch: 0, consume: 0, write: 0 };
    const store = new Map<string, OwmCached>();
    const k = (x: unknown) => JSON.stringify(x);
    let now = opts.now ?? Date.parse("2026-12-10T12:00:00Z");
    const deps: OwmDeps = {
      now: () => now,
      readCache: async (key) => store.get(k(key)) ?? null,
      writeCache: async (key, payload) => { calls.write++; store.set(k(key), { payload, fetched_at: new Date(now).toISOString() }); },
      consume: async () => { calls.consume++; return opts.allow ?? true; },
      fetchJson: async () => { calls.fetch++; return { ok: true, status: 200, body: { n: calls.fetch } }; },
    };
    return { deps, calls, store, k, advance: (min: number) => { now += min * 60_000; } };
  }

  it("rounds the place to 2 decimals", () => {
    expect(owmCacheKey("forecast", 52.29654, -0.31341)).toEqual({ endpoint: "forecast", lat: 52.3, lon: -0.31 });
  });
  it("serves the second call for the same place from the cache, uncounted", async () => {
    const f = fake();
    const a = await getOpenWeather(f.deps, "u1", "forecast", 52.2965, -0.3134);
    const b = await getOpenWeather(f.deps, "u2", "forecast", 52.2999, -0.3101);
    expect([a.source, b.source]).toEqual(["live", "cache"]);
    expect(b.data).toEqual({ n: 1 });
    expect(f.calls).toEqual({ fetch: 1, consume: 1, write: 1 });
  });
  it("calls again after 30 minutes, and keeps the two endpoints apart", async () => {
    const f = fake();
    await getOpenWeather(f.deps, "u1", "forecast", 52.3, -0.31);
    expect((await getOpenWeather(f.deps, "u1", "weather", 52.3, -0.31)).source).toBe("live");
    f.advance(OWM_CACHE_MINUTES - 1);
    expect((await getOpenWeather(f.deps, "u1", "forecast", 52.3, -0.31)).source).toBe("cache");
    f.advance(2);
    expect((await getOpenWeather(f.deps, "u1", "forecast", 52.3, -0.31)).source).toBe("live");
  });
  it("over the cap: an earlier answer if there is one, else nothing, and never a call", async () => {
    const f = fake({ allow: false });
    const none = await getOpenWeather(f.deps, "u1", "forecast", 52.3, -0.31);
    expect(none).toEqual({ data: null, source: "capped", status: 429 });
    f.store.set(f.k(owmCacheKey("forecast", 52.3, -0.31)), { payload: { old: true }, fetched_at: "2026-12-10T11:00:00Z" });
    const stale = await getOpenWeather(f.deps, "u1", "forecast", 52.3, -0.31);
    expect(stale).toEqual({ data: { old: true }, source: "stale" });
    expect(f.calls.fetch).toBe(0);
  });
});
