// Prompt 300 — every public address and sender in one place. Defaults are today's values.
// No function may write an "itscatching" address of its own: import it from here.
export const SITE_URL = Deno.env.get("PUBLIC_SHARE_URL") ?? "https://itscatching.uk"; // share links /s/ /g/
export const APP_URL = Deno.env.get("PUBLIC_SITE_URL") ?? "https://app.itscatching.uk"; // the PWA
export const MAIL_FROM = Deno.env.get("MAIL_FROM") ?? "It's Catching <hello@itscatching.fish>";
export const CONTACT_EMAIL = Deno.env.get("CONTACT_EMAIL") ?? "hello@itscatching.fish";
// Sent to the Environment Agency and other gauge services so they can see who is calling.
export const RIVER_USER_AGENT = `itscatching-river-conditions/1.0 (+${SITE_URL})`;

export const INCIDENT_FALLBACK_EMAIL = Deno.env.get("INCIDENT_FALLBACK_EMAIL") ?? "hello@itscatching.fish";
