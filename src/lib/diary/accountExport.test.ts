import { vi, it, expect } from "vitest";
vi.mock("@/integrations/supabase/client",()=>({supabase:{}}));
import { readAllPages } from "./accountExport";
it("reads more than 1000 rows without losing pages under a lower service cap",async()=>{
  const all=Array.from({length:1203},(_,id)=>({id})); const offsets:number[]=[];
  const rows=await readAllPages("session_trails",()=>({range:async(start:number)=>{offsets.push(start);return {data:all.slice(start,start+250),error:null,count:all.length};}}));
  expect(rows).toEqual(all);expect(offsets).toEqual([0,250,500,750,1000]);
});
it("stops on a failed page rather than returning a partial account copy",async()=>{
  let calls=0;
  await expect(readAllPages("session_events",()=>({range:async()=> ++calls===1?{data:[{id:1}],error:null,count:2}:{data:null,error:{message:"failed"}}}))).rejects.toThrow("Export failed: session_events");
});
