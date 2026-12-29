import { it,expect } from "vitest";
import { mayUseDiarySummary } from "../../supabase/functions/_shared/advice_privacy";
const shared={user_id:null,fishing_sessions:{shared_for_advice:true}};
it("ownerless private sessions stay out of shared advice",()=>expect(mayUseDiarySummary({...shared,fishing_sessions:{shared_for_advice:false}},"caller",new Set(),false)).toBe(false));
it("ownerless shared sessions still feed advice",()=>expect(mayUseDiarySummary(shared,"caller",new Set(),false)).toBe(true));
it("a caller can still use their own private diary",()=>expect(mayUseDiarySummary({user_id:"caller",fishing_sessions:{shared_for_advice:false}},"caller",new Set(["caller"]),true)).toBe(true));
it("missing stamps, opted-out users and failed preference reads fail closed",()=>{expect(mayUseDiarySummary({user_id:null},"caller",new Set(),false)).toBe(false);expect(mayUseDiarySummary({...shared,user_id:"other"},"caller",new Set(["other"]),false)).toBe(false);expect(mayUseDiarySummary(shared,"caller",new Set(),true)).toBe(false);});
