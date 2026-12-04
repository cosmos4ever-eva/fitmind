import test from "node:test";
import assert from "node:assert/strict";
import { createBrowserMcp } from "../fitmind-server/src/browser-mcp.mjs";
const report = (id, date, userId="local-user", version="0.4.0") => ({
  workoutId:id, capturedAt:date, userId, schemaVersion:"motion-report/v1",status:"ready",exerciseId:"side-lying-tuck-lift-return",
  metrics:{repCount:15,amplitudeRetentionPercent:97,medianPeakKneeAngle:176,maxTorsoDriftDegrees:18,visibilityCoverage:.95},
  provenance:{algorithmVersion:version}, reviewMoments:[],
});
function fixture(t) {
  const state = {history:[],current:null,reviews:[],memory:[],writable:true};
  const mcp = createBrowserMcp({getHistory:()=>state.history,getReport:()=>state.current,getReviews:()=>state.reviews,
    getMemory:()=>state.memory,setMemory:value=>{if(!state.writable)return false;state.memory=value;return true;}});
  t.after(()=>mcp.close());return {mcp,state};
}
test("browser MCP reads live saved records without import and compares the latest after reload",async t=>{
  const {mcp,state}=fixture(t);
  assert.equal((await mcp.call("read_workout")).report,null);
  assert.equal((await mcp.call("compare_workouts")).status,"not-scoreable");
  state.history=[report("a","2026-12-01T10:00:00Z"),report("b","2026-12-02T10:00:00Z")];
  state.history[1].metrics.repCount=18;
  assert.equal((await mcp.call("read_training_history")).reports.length,2);
  assert.equal((await mcp.call("read_workout")).report.workoutId,"b");
  assert.equal((await mcp.call("compare_workouts")).changes.repCount.delta,3);
  state.history.push(report("foreign","2026-12-03T10:00:00Z","other"));
  assert.equal((await mcp.call("compare_workouts",{workoutId:"b"})).previousWorkoutId,"a");
  state.history[1].provenance.algorithmVersion="next";
  assert.equal((await mcp.call("compare_workouts",{workoutId:"b"})).versionMismatch,true);
  state.reviews=[{schemaVersion:"fitmind-review/v2",report:state.history[1],recordedAt:"2026-12-04",correction:{source:"user",actualRepCount:12}}];
  assert.equal((await mcp.call("read_workout",{workoutId:"b"})).count.value,12);
  assert.ok(mcp.getTrace().every(item=>item.protocol==="mcp" && item.method==="tools/call"));
});
test("preference updates and deletion require one-use host grants and preserve existing data on failures",async t=>{
  const {mcp,state}=fixture(t);
  const next=[{category:"reminder-preference",value:"更少提醒",status:"confirmed",source:"user"}];
  await assert.rejects(mcp.call("apply_preferences",{grant:"model-invented",memories:next}));
  assert.deepEqual(state.memory,[]);
  await mcp.commitPreferences(next,[]);
  assert.equal((await mcp.call("read_preferences")).memories[0].value,"更少提醒");
  await assert.rejects(mcp.commitPreferences([],[]),/变化/);
  state.writable=false;
  await assert.rejects(mcp.commitPreferences([],next),/保存/);
  assert.deepEqual(state.memory,next);
  state.writable=true;
  await mcp.commitPreferences([],next);
  assert.deepEqual(state.memory,[]);
  await assert.rejects(mcp.commitPreferences([{category:"injury",value:"bad"}],[]));
  assert.equal((await mcp.listTools()).tools.length,5);
});
