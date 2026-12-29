/** The token RPC is the authority; also reject an invite that expired while its page was open. */
export function groupInviteUsable(links: {type: string; expires_at?: string | null}[] | null | undefined, error: unknown, now=Date.now()): boolean {
  return !error && !!links?.some(link => link.type === "group_invite" && (link.expires_at === null || (typeof link.expires_at === "string" && Date.parse(link.expires_at) > now)));
}
