import test from "node:test";
import assert from "node:assert/strict";
import { createAgentGraph } from "../fitmind-server/src/agent-graph.mjs";
const run = (message, plan) => createAgentGraph(async () => plan).invoke({ input: { message, memory: [], session: {}, turns: [] } });
test("LangGraph routes validated memory candidates without persisting", async () => {
  const result = await run("今天少提醒", { intent: "memory", memories: [{ category: "reminder-preference", value: "更少提醒", scope: "long_term", evidence: "今天少提醒" }] });
  assert.equal(result.plan.memories[0].scope, "session");
  assert.equal(result.toolResult.persisted, false);
  assert.deepEqual(result.trace.map(t => t.node), ["read_memory", "infer_plan", "validate", "stage_candidates", "output_guard"]);
});
test("LangGraph invokes cited knowledge tool and preserves refusal gates", async () => {
  for (const [query, expected] of [["侧卧抬腿要注意什么？", "answered"], ["膝盖疼是受伤了吗？", "refused"], ["我这次动作怎样？", "refused"]]) {
    const result = await run(query, { intent: "knowledge", memories: [] });
    assert.equal(result.toolResult.status, expected); assert.ok(result.trace.some(t => t.tool === "retrieve_knowledge"));
  }
});
test("LangGraph delegates private report tools and rejects invalid plans", async () => {
  const result = await run("和上次比较", { intent: "compare", memories: [] });
  assert.equal(result.toolResult.delegated, "compare_workouts"); assert.equal(result.toolResult.location, "browser");
  await assert.rejects(run("hi", { intent: "delete_everything", memories: [] }));
});
