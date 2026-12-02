import test from "node:test";
import assert from "node:assert/strict";
import { newAgentSession, activeSession, applyAgentTurn, localAgentPlan, decideCandidate, effectiveAgentMemory, recordAgentBehavior, validateAgentPlan, SESSION_TTL_MS } from "../fitmind-agent.mjs";
import { createSessionPolicy } from "../fitmind-session-agent.mjs";

const turn = (message, session = newAgentSession(1000), memories = [], plan = localAgentPlan(message)) =>
  applyAgentTurn({ message, session, memories, plan, now: 1000 });

test("today's requests stay short-term and change the current policy only", () => {
  const result = turn("今天只练十分钟，少打断我");
  assert.equal(result.memories.length, 0);
  assert.equal(result.session.temporary["time-budget"].value, "10");
  const policy = createSessionPolicy({ confirmedMemory: effectiveAgentMemory([], result.session, 1000) });
  assert.equal(policy.consecutiveDeviations, 4);
  assert.deepEqual(activeSession(result.session, 1001 + SESSION_TTL_MS).temporary, {});
  assert.equal(turn("这次练了15次").session.temporary["time-budget"], undefined);
});
test("explicit future preference persists and newer instruction replaces it", () => {
  const first = turn("以后少打断我");
  assert.equal(first.memories[0].value, "更少提醒");
  assert.equal(first.memories[0].source, "explicit-user-directive");
  const next = turn("以后恢复默认提醒", newAgentSession(1000), first.memories);
  assert.equal(next.memories.length, 1);
  assert.equal(next.memories[0].value, "默认提醒");
});
test("inferred preference needs confirmation and rejection is not a durable write", () => {
  const result = turn("提醒太多了");
  assert.equal(result.memories.length, 0);
  assert.equal(result.session.pending.length, 1);
  const rejected = decideCandidate({ ...result, category: "reminder-preference", accept: false, now: 1000 });
  assert.equal(rejected.memories.length, 0);
  const accepted = decideCandidate({ ...result, category: "reminder-preference", accept: true, now: 1000 });
  assert.equal(accepted.memories[0].source, "agent-inference-confirmed");
  assert.throws(() => decideCandidate({ ...result, category: "reminder-preference", accept: true, now: SESSION_TTL_MS + 1001 }));
});
test("model cannot promote temporary facts or invent evidence into durable memory", () => {
  const message = "今天少提醒";
  const plan = { intent: "memory", reply: "", memories: [{ category: "reminder-preference", value: "更少提醒", scope: "long_term", evidence: message }] };
  const result = turn(message, undefined, [], plan);
  assert.equal(result.memories.length, 0);
  assert.equal(result.session.temporary["reminder-preference"].value, "更少提醒");
  assert.equal(validateAgentPlan({ ...plan, memories: [{ ...plan.memories[0], evidence: "伪造证据" }] }, message).memories.length, 0);
  assert.equal(turn("如果以后少打断我会怎样").memories.length, 0);
});
test("forget removes the long-term preference and pending/temporary counterparts", () => {
  const first = turn("以后少打断我");
  const result = turn("忘掉我的提醒偏好", first.session, first.memories);
  assert.equal(result.memories.length, 0);
  assert.equal(result.session.pending.length, 0);
});
test("three behavioral events only create a pending inference", () => {
  let state = newAgentSession(1000);
  state = recordAgentBehavior(state, "dismiss-reminder", 1000);
  state = recordAgentBehavior(state, "dismiss-reminder", 1000);
  assert.equal(state.pending.length, 0);
  state = recordAgentBehavior(state, "dismiss-reminder", 1000);
  assert.equal(state.pending.length, 1);
  assert.equal(effectiveAgentMemory([], state, 1000).length, 0);
});
test("session override wins now, while ending it restores the durable preference", () => {
  const first = turn("以后少打断我");
  const temporary = turn("今天恢复默认提醒", first.session, first.memories);
  assert.equal(effectiveAgentMemory(first.memories, temporary.session, 1000)[0].value, "默认提醒");
  assert.equal(effectiveAgentMemory(first.memories, newAgentSession(1000), 1000)[0].value, "更少提醒");
});

test("mixed temporary and future clauses retain their own scope", () => {
  const result = turn("今天只练十分钟，以后少打断我");
  assert.equal(result.session.temporary["time-budget"].value, "10");
  assert.equal(result.memories[0].value, "更少提醒");
  assert.equal(result.session.temporary["reminder-preference"], undefined);
});
