import { it,expect } from "vitest";
import { groupInviteUsable } from "./groupInvite";
const now=Date.parse("2026-12-29T12:00:00Z");
it("kept group invites are usable",()=>expect(groupInviteUsable([{type:"group_invite",expires_at:null}],null,now)).toBe(true));
it("ordinary group invites expire even on an open page",()=>{expect(groupInviteUsable([{type:"group_invite",expires_at:"2026-12-30"}],null,now)).toBe(true);expect(groupInviteUsable([{type:"group_invite",expires_at:"2026-12-29T12:00:00Z"}],null,now)).toBe(false);});
it("missing, wrong-type and failed token reads cannot join",()=>{expect(groupInviteUsable([],null,now)).toBe(false);expect(groupInviteUsable([{type:"session",expires_at:null}],null,now)).toBe(false);expect(groupInviteUsable([{type:"group_invite",expires_at:null}],new Error("read failed"),now)).toBe(false);});
