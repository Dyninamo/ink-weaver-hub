import { isTestLogin, validateTestDate, validateTestWeather, validateTestRiver } from '../_shared/test_inputs.ts';
export const TEST_INPUTS_TABLE = 'advice_test_inputs';
// deno-lint-ignore no-explicit-any
export async function checkTestInputRows(admin: any, rows: unknown[]): Promise<{ok:true} | {ok:false;error:string}> {
  const checked = new Set<string>();
  for (const value of rows) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {ok:false,error:'advice_test_inputs: every row must be an object'};
    const r = value as Record<string,unknown>;
    if (Object.keys(r).some(k => !['user_id','active','label','test_date','test_weather','test_river','updated_at'].includes(k))) return {ok:false,error:'advice_test_inputs: unknown column'};
    if (typeof r.user_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.user_id)) return {ok:false,error:'advice_test_inputs: user_id must be a UUID'};
    if (!checked.has(r.user_id) && !(await isTestLogin(admin,r.user_id))) return {ok:false,error:'advice_test_inputs: user_id must be a user test fixture'};
    checked.add(r.user_id);
    if (r.active !== undefined && typeof r.active !== 'boolean') return {ok:false,error:'advice_test_inputs: active must be boolean'};
    if (r.label != null && (typeof r.label !== 'string' || r.label.length > 255)) return {ok:false,error:'advice_test_inputs: label must be at most 255 characters'};
    if (r.updated_at !== undefined && (typeof r.updated_at !== 'string' || !Number.isFinite(Date.parse(r.updated_at)))) return {ok:false,error:'advice_test_inputs: invalid updated_at'};
    for (const [key,validate] of [['test_date',validateTestDate],['test_weather',validateTestWeather],['test_river',validateTestRiver]] as const) {
      if (r[key] != null) { const result = validate(r[key]); if (!result.ok) return result; }
    }
  }
  return {ok:true};
}
