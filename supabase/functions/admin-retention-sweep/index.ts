import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { requireAdmin } from "../_shared/admin_auth.ts";
import { requireEnv } from "../_shared/env.ts";
import { runRetention, type RetentionApi } from "./logic.ts";
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
 try {
  const auth=await requireAdmin(req); if(!auth.ok) return reply(auth.status,{error:auth.error});
  if(req.method!=="POST") return reply(405,{error:"method_not_allowed"});
  let body:unknown; try { body=await req.json(); } catch { return reply(400,{error:"invalid action"}); }
  const admin=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
  const api:RetentionApi={
   async list(bucket,prefix,limit,offset) {
    const {data,error}=await admin.storage.from(bucket).list(prefix,{limit,offset,sortBy:{column:"name",order:"asc"}});
    if(error) { console.error("retention list failed",error.message); throw error; }
    return (data??[]).map(o=>({name:o.name,isFolder:o.id==null,created_at:o.created_at}));
   },
   async remove(bucket,paths) { const {error}=await admin.storage.from(bucket).remove(paths); if(error){console.error("retention remove failed",error.message);throw error;} },
   async deleteBucket(bucket) { const {error}=await admin.storage.deleteBucket(bucket); if(error){console.error("retention deleteBucket failed",error.message);throw error;} },
  };
  const answer=await runRetention(api,body); return reply(answer.status,answer.body);
 } catch(error) {console.error("admin-retention-sweep failed",(error as Error).message);return reply(500,{error:"Internal error"});}
});
