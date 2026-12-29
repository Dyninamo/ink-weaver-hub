export interface RetentionItem { name: string; isFolder: boolean; created_at?: string | null }
export interface RetentionApi {
  list(bucket: string, prefix: string, limit: number, offset: number): Promise<RetentionItem[]>;
  remove(bucket: string, paths: string[]): Promise<void>;
  deleteBucket(bucket: string): Promise<void>;
}
class StepError extends Error { constructor(public step: string) { super(step); } }
async function walk(api: RetentionApi, bucket: string, prefix: string, out: string[], oldBefore?: number, cap=Infinity): Promise<void> {
  for(let offset=0;out.length<cap;) {
    let page: RetentionItem[];
    try { page=await api.list(bucket,prefix,100,offset); } catch { throw new StepError("list"); }
    if(!page.length) return;
    for(const item of page) {
      const path=prefix?`${prefix}/${item.name}`:item.name;
      if(item.isFolder) await walk(api,bucket,path,out,oldBefore,cap);
      else if(oldBefore===undefined || (item.created_at && Date.parse(item.created_at)<oldBefore)) out.push(path);
      if(out.length>=cap) return;
    }
    offset+=page.length;
  }
}
export async function runRetention(api: RetentionApi, body: unknown, now=Date.now()): Promise<{status:number;body:Record<string,unknown>}> {
  if(!body || typeof body!=="object" || Array.isArray(body)) return {status:400,body:{error:"invalid action"}};
  const {action,dry_run}=body as {action?:unknown;dry_run?:unknown};
  if((action!=="empty_transcripts" && action!=="sweep") || (dry_run!==undefined && typeof dry_run!=="boolean")) return {status:400,body:{error:"invalid action"}};
  const dry=dry_run!==false, bucket=action==="sweep"?"diary-logs":"session-transcripts", files:string[]=[];
  try {
    await walk(api,bucket,"",files,action==="sweep"?now-365*86400000:undefined,action==="sweep"?2001:Infinity);
    const selected=action==="sweep"?files.slice(0,2000):files;
    let removed=0;
    if(!dry) {
      for(let i=0;i<selected.length;i+=100) {
        try { await api.remove(bucket,selected.slice(i,i+100)); } catch { throw new StepError("remove"); }
        removed+=Math.min(100,selected.length-i);
      }
      if(action==="empty_transcripts") {
        try { await api.deleteBucket(bucket); } catch { throw new StepError("deleteBucket"); }
      }
    }
    return {status:200,body:action==="sweep"?{diary_logs_found:selected.length,diary_logs_removed:removed,more:files.length>2000}:{found:files.length,removed,bucket_deleted:!dry}};
  } catch(error) { return {status:502,body:{error:"storage",step:error instanceof StepError?error.step:"unknown"}}; }
}
