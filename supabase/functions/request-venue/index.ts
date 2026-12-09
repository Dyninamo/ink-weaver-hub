// Prompt 296 — an angler asks for a water. The service decides whether it is already known
// ("Did you mean…?"); if not it creates a provisional venue (UR-…) that only its requesters see.
// Signed-in users only. Writes go through the service role; venues_new is never written by a user.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";
import { requireEnv } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { isListed, isRequester } from "../_shared/venue_visibility.ts";
import { parseRequestVenueBody } from "./body.ts";
import { findCandidates, nameKeys, withoutTestOnly, type VenueRow } from "./candidates.ts";
import { loadTestFixtures } from "../_shared/test_fixtures.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const VENUE_FIELDS = "venue_id, name, full_name, level, latitude, longitude, lifecycle";
const LIMIT_MESSAGE = "venue request limit reached";

// deno-lint-ignore no-explicit-any
async function readAll(build: () => any): Promise<VenueRow[]> {
  const out: VenueRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order("venue_id").range(from, from + 999);
    if (error) throw new Error(`venues_new: ${error.message}`);
    out.push(...((data ?? []) as VenueRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const auth = await requireUser(req, corsHeaders);
  if (auth.error) return auth.error;
  const user = auth.user;
  const who = user.id.slice(0, 8);
  const log = (outcome: string, candidates = 0) =>
    console.log(`[request-venue] user=${who} outcome=${outcome} candidates=${candidates}`);

  if (req.method !== "POST") return json(405, { error: "POST a JSON body" });
  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { error: "body must be JSON" }); }
  const parsed = parseRequestVenueBody(raw);
  if (!parsed.ok) { log("invalid"); return json(400, { error: parsed.error }); }
  const body = parsed.body;

  try {
    const admin = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    // Reads as the caller: the venues_new policy returns exactly what this angler may see.
    const asUser = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });

    // 297: provisional venues asked for only by test logins are for test logins only.
    const realCallerHidden = async (): Promise<string[]> => {
      if ((await loadTestFixtures(admin)).users.has(user.id)) return [];
      const { data, error } = await admin.rpc("test_only_venue_ids");
      if (error) throw new Error(`test_only_venue_ids: ${error.message}`);
      return ((data ?? []) as string[]);
    };

    // 1. Idempotency
    const requestId = body.request_id ?? `req_srv_${crypto.randomUUID()}`;
    if (body.request_id) {
      const { data: prior, error } = await admin.from("venue_requests")
        .select("user_id, status, venue_id, provisional_venue_id").eq("request_id", requestId).maybeSingle();
      if (error) throw new Error(`venue_requests: ${error.message}`);
      if (prior) {
        if (prior.user_id !== user.id) { log("request_id_taken"); return json(409, { error: "request_id belongs to another request" }); }
        log("replay");
        return json(200, { status: prior.status, venue_id: prior.venue_id ?? prior.provisional_venue_id ?? null, request_id: requestId });
      }
    }

    const requestRow = {
      request_id: requestId, user_id: user.id, source: body.source,
      queried_name: body.name, extracted_name: body.name,
      water_type: body.water_type, water_type_id: body.water_type === "stillwater" ? 1 : 3,
      county: body.county, full_query: [body.name, body.county].filter(Boolean).join(" "),
      latitude: body.latitude, longitude: body.longitude,
      website_url: body.website_url, facebook_url: body.facebook_url, user_notes: body.notes,
    };
    // deno-lint-ignore no-explicit-any
    const writeFailure = (error: any) => {
      const message = String(error?.message ?? error);
      if (message.includes(LIMIT_MESSAGE)) { log("limit"); return json(429, { error: "limit", detail: message }); }
      if (error?.code === "23505") { log("request_id_taken"); return json(409, { error: "request_id belongs to another request" }); }
      throw new Error(message);
    };

    // 3. The angler picked a candidate
    if (body.confirm_venue_id) {
      const { data: venue, error } = await admin.from("venues_new")
        .select("venue_id, lifecycle").eq("venue_id", body.confirm_venue_id).maybeSingle();
      if (error) throw new Error(`venues_new: ${error.message}`);
      let listed = false;
      if (venue && isListed(venue.lifecycle)) {
        // A listed venue must also be visible to this angler (test venues are not, to others).
        const { data: seen, error: seenErr } = await asUser.from("venues_new")
          .select("venue_id").eq("venue_id", venue.venue_id).maybeSingle();
        if (seenErr) throw new Error(`venues_new: ${seenErr.message}`);
        listed = !!seen;
      }
      const hiddenTest = !!venue && !listed && venue.lifecycle === "provisional" &&
        (await realCallerHidden()).includes(venue.venue_id);
      if (!venue || hiddenTest || (!listed && venue.lifecycle !== "provisional")) {
        log("confirm_not_found");
        return json(404, { error: "venue not found" });
      }
      if (listed) {
        const { error: insErr } = await admin.from("venue_requests")
          .insert({ ...requestRow, status: "aliased", venue_id: venue.venue_id });
        if (insErr) return writeFailure(insErr);
        log("aliased");
        return json(201, { status: "aliased", venue_id: venue.venue_id, request_id: requestId });
      }
      // Another angler's provisional venue: join it (once).
      if (!(await isRequester(admin, venue.venue_id, user.id))) {
        const { error: insErr } = await admin.from("venue_requests")
          .insert({ ...requestRow, status: "provisional", provisional_venue_id: venue.venue_id });
        if (insErr) return writeFailure(insErr);
      }
      log("joined");
      return json(201, { status: "provisional", venue_id: venue.venue_id, request_id: requestId });
    }

    // 4. Candidates: what this angler can see, plus anyone's provisional venues
    if (!body.force_new) {
      const [visible, everyProvisional] = await Promise.all([
        readAll(() => asUser.from("venues_new").select(VENUE_FIELDS)),
        readAll(() => admin.from("venues_new").select(VENUE_FIELDS).eq("lifecycle", "provisional")),
      ]);
      const provisional = everyProvisional.length === 0
        ? everyProvisional
        : withoutTestOnly(everyProvisional, await realCallerHidden(), false);
      const byId = new Map<string, VenueRow>();
      for (const v of [...visible, ...provisional]) byId.set(v.venue_id, v);
      const { data: aliases, error: aliasErr } = await admin.from("venue_aliases")
        .select("venue_id").eq("status", "confirmed").in("alias_norm", nameKeys(body.name));
      if (aliasErr) throw new Error(`venue_aliases: ${aliasErr.message}`);
      const candidates = findCandidates(
        { name: body.name, latitude: body.latitude!, longitude: body.longitude!, water_type: body.water_type },
        [...byId.values()],
        new Set((aliases ?? []).map((a) => a.venue_id as string)),
      );
      if (candidates.length > 0) {
        log("candidates", candidates.length);
        return json(200, { status: "candidates", candidates });
      }
    }

    // 5. A new provisional venue and its request, in one transaction
    const { data: made, error: rpcErr } = await admin.rpc("create_provisional_venue_request", {
      p_user: user.id, p_request_id: requestId, p_name: body.name, p_water_type: body.water_type,
      p_latitude: body.latitude, p_longitude: body.longitude, p_county: body.county,
      p_region_id: body.region_id, p_website_url: body.website_url, p_facebook_url: body.facebook_url,
      p_notes: body.notes, p_source: body.source,
    });
    if (rpcErr) return writeFailure(rpcErr);
    log("provisional");
    return json(201, { status: "provisional", venue_id: made.venue_id, request_id: requestId });
  } catch (e) {
    console.error(`[request-venue] user=${who} failed:`, e instanceof Error ? e.message : String(e));
    return json(500, { error: "Internal error" });
  }
});
