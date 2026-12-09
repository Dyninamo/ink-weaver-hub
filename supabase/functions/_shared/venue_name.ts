// Prompt 296 — venue name key. A port of master's Database/venue_identity.py normalise();
// every case in venue_name_normalise_cases.json must come out the same (venue_name.test.ts).
// Python's \w is Unicode, so punctuation is "anything but letters, digits, _, space and -".
const AREA_SUFFIX = /,\s*[^,]+$/u;
const LEADING_VERB = /^(?:on|at|fishing|fished)\s+/iu;
const LEADING_ARTICLE = /^(?:the)\s+/iu;
const PUNCT = /[^\p{L}\p{N}_\s-]/gu;
const WS = /\s+/gu;

export function normalise(name: string | null | undefined, { stripArea = true }: { stripArea?: boolean } = {}): string {
  if (!name) return "";
  let s = name.trim();
  s = s.replace(/&/g, " and ");
  if (stripArea) s = s.replace(AREA_SUFFIX, "");
  s = s.replace(PUNCT, " ");
  s = s.replace(WS, " ").trim().toLowerCase();
  let prev: string | null = null;
  while (prev !== s) {
    prev = s;
    s = s.replace(LEADING_VERB, "");
    s = s.replace(LEADING_ARTICLE, "");
  }
  return s.replace(WS, " ").trim();
}
