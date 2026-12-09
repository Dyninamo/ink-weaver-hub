// Prompt 303: where to go after sign-in. Only a path inside this app is accepted.
export const REDIRECT_KEY = "auth:redirect";

export function safeRedirect(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value;
}
