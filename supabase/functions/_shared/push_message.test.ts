import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildFcmMessage, parseServiceAccount } from "./push_message.ts";
const read = async (name: string) => JSON.parse(await Deno.readTextFile(new URL(name, import.meta.url)));
for (const c of (await read("./push_message_cases.json")).cases) {
  Deno.test(c.name, () => assertEquals(buildFcmMessage({ ...c.outbox, alert_id: c.outbox.id, user_id: c.outbox.user_key }, c.token), c.fcm));
}
Deno.test("missing or incomplete service account is not configured", () => {
  for (const raw of [undefined, "", "{}", "bad json"]) assertEquals(parseServiceAccount(raw), null);
});
