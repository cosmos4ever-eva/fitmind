import test from "node:test";
import assert from "node:assert/strict";
import { createReflection, captureReflection, saveReflection, nextSessionBriefing } from "../fitmind-reflection.mjs";
import { applyAgentTurn, newAgentSession, localAgentPlan, decideCandidate, effectiveAgentMemory, activeSession, SESSION_TTL_MS } from "../fitmind-agent.mjs";
import { createSessionPolicy } from "../fitmind-session-agent.mjs";
const report = { schemaVersion: "motion-report/v1", status: "ready", workoutId: "a", userId: "local-user", exerciseId: "side-lying-tuck-lift-return", capturedAt: "2026-12-02T00:00:00Z", metrics: { repCount: 15, amplitudeRetentionPercent: 70 }, reviewMoments: [{ timestampMs: 12300 }], provenance: { algorithmVersion: "0.4.0" } };
const answer = text => captureReflection(createReflection(report), report, text, 1000);

test("proactive question cites only report evidence, with refusal and missing-moment gates", () => {
  const reflection = createReflection(report);
  assert.ok(reflection.question.includes("70%")); assert.equal(reflection.timestampMs, 12300);
  assert.ok(!reflection.question.includes("节奏变慢"));
  assert.equal(createReflection({ ...report, status: "insufficient-visibility" }), null);
  assert.equal(createReflection(null), null);
  assert.equal(createReflection({ ...report, reviewMoments: [] }).timestampMs, null);
});
test("temporary fatigue stays in the episode and never becomes a next-session condition", () => {
  const message = "今天没睡好，有点累";
  let session = newAgentSession(1000); session.reflection = answer(message);
  const result = applyAgentTurn({ session, memories: [], message, plan: localAgentPlan(message), now: 1000 });
  assert.deepEqual(result.memories, []); assert.deepEqual(result.session.pending, []);
  const records = saveReflection([], result.session.reflection, report, 1000);
  const briefing = nextSessionBriefing({ reports: [report], reflections: records });
  assert.ok(briefing.includes("不会当成你今天的状态")); assert.ok(!briefing.includes("没睡好"));
  assert.equal(activeSession(result.session, 1001 + SESSION_TTL_MS).reflection, undefined);
});
test("preference confirmation closes the loop and forgetting removes next-session personalization", () => {
  const message = "我习惯慢一点做";
  const result = applyAgentTurn({ session: newAgentSession(1000), memories: [], message, plan: localAgentPlan(message), now: 1000 });
  assert.equal(result.memories.length, 0); assert.equal(result.session.pending.length, 1);
  const confirmed = decideCandidate({ ...result, category: "training-focus", accept: true, now: 1000 });
  const next = newAgentSession(1100);
  assert.equal(createSessionPolicy({ confirmedMemory: effectiveAgentMemory(confirmed.memories, next, 1100) }).focus, "按自己习惯的慢节奏复盘");
  const forgotten = applyAgentTurn({ session: next, memories: confirmed.memories, message: "忘掉训练重点", plan: localAgentPlan("忘掉训练重点"), now: 1100 });
  assert.ok(!nextSessionBriefing({ memories: forgotten.memories }).includes("慢节奏"));
});
test("confirmed disagreement changes next policy without rewriting the original metrics", () => {
  const snapshot = JSON.stringify(report);
  const records = saveReflection([], answer("这里是在调整机位，观察不准"), report);
  assert.equal(createSessionPolicy({ recentReports: [report] }).targetRepCount, 13);
  assert.equal(createSessionPolicy({ recentReports: [report], confirmedReflections: records }).targetRepCount, 15);
  assert.equal(JSON.stringify(report), snapshot);
  assert.equal(createSessionPolicy({ recentReports: [report], confirmedReflections: [] }).targetRepCount, 13);
  assert.equal(createSessionPolicy({ recentReports: [{ ...report, userId: "another" }], confirmedReflections: records }).targetRepCount, 13);
});
test("wrong workout, skipped answers, unrelated questions and unsaved feedback cannot affect history", () => {
  const initial = createReflection(report);
  assert.equal(captureReflection(initial, { ...report, workoutId: "b" }, "累了"), initial);
  assert.equal(captureReflection(initial, report, "为什么提醒这么多？"), initial);
  const skipped = { ...initial, state: "skipped" };
  assert.equal(captureReflection(skipped, report, "累了"), skipped);
  assert.throws(() => saveReflection([], initial, report));
  assert.throws(() => saveReflection([], answer("累了"), { ...report, workoutId: "b" }));
  assert.equal(answer("我不是主动降低幅度").feedback.kind, "self-report");
});
test("correcting feedback replaces one episode rather than creating duplicate history", () => {
  let records = saveReflection([], answer("今天有点累"), report, 1000);
  records = saveReflection(records, answer("我主动降低了幅度"), report, 2000);
  assert.equal(records.length, 1); assert.equal(records[0].feedback.kind, "intentional-amplitude");
  assert.equal(createSessionPolicy({ recentReports: [report], confirmedReflections: records }).targetRepCount, 15);
});

test("semantic answers require exact user evidence and remain self-reports", () => {
  const message = '刚才有人按门铃，我去应了一声';
  const initial = createReflection(report);
  assert.equal(captureReflection(initial, report, message), initial);
  const marked = captureReflection(initial, report, message, 1000, { evidence: message });
  assert.equal(marked.feedback.text, message);
  assert.equal(marked.feedback.source, 'user-self-report');
  assert.equal(captureReflection(initial, report, message, 1000, { evidence: '模型补写的原因' }), initial);
});
