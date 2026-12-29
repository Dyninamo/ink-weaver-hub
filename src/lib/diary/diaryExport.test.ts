import { it, expect } from "vitest";
import { fromRemote, type RemoteSessionRow, type RemoteEventRow } from "./diaryModel";
import { catchesCsv, CATCH_HEADER } from "./diaryExport";
it("exports two remote catches with the phone header and kept outcome", () => {
  const session: RemoteSessionRow = {id:"one",venue_id:"V",venue_name:"Water",session_date:"2026-12-16",start_time:null,end_time:null,duration_minutes:60};
  const event: RemoteEventRow = {id:"c",event_type:"catch",event_time:null,species:"Brown Trout",weight_lb:1,weight_oz:8,length_inches:null,fly_pattern:"Diawl Bach",fly_size:12,rig_position:"point",retrieve:null,depth_zone:null,kept_released:"kept",latitude:null,longitude:null,sort_order:0};
  const lines = catchesCsv([fromRemote(session,[event]),fromRemote({...session,id:"two"},[{...event,id:"d"}])]).trim().split("\r\n");
  expect(lines[0]).toBe(CATCH_HEADER.join(",")); expect(lines).toHaveLength(3); expect(lines.slice(1).map(l=>l.split(",")[11])).toEqual(["kept","kept"]);
});
