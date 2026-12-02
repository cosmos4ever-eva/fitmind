import test from "node:test";
import assert from "node:assert/strict";
import { saveMemory, resolveRepCount } from "../fitmind-memory.mjs";
import { compareWithPreviousWorkout } from "../fitmind-history.mjs";
import { createSessionPolicy } from "../fitmind-session-agent.mjs";
const report = (id, date, reps = 14, version = "0.4.0") => ({ workoutId: id, userId: "u", exerciseId: "side",
  schemaVersion: "motion-report/v1", status: "ready", capturedAt: date,
  metrics: { repCount: reps, amplitudeRetentionPercent: 95, medianPeakKneeAngle: 170, maxTorsoDriftDegrees: 4 },
  provenance: { algorithmVersion: version } });
const old = report("old", "2026-12-01"), current = report("new", "2026-12-02", 18);
const review = (r, count, date = "2026-12-02") => ({ schemaVersion: "fitmind-review/v2", report: r,
  correction: { source: "user", actualRepCount: count }, recordedAt: date });
test("corrections affect counts only, preserving raw reports and metric sources", () => {
  const before = JSON.stringify([old, current]);
  const comparison = compareWithPreviousWorkout(current, [old], [review(old, 15), review(current, 20)]);
  assert.equal(comparison.deltas.repCount, 5);
  assert.equal(comparison.changes.repCount.previousOriginal, 14);
  assert.equal(comparison.changes.repCount.currentSource, "user-confirmed");
  assert.equal(comparison.changes.medianPeakKneeAngle.currentSource, "model");
  assert.equal(JSON.stringify([old, current]), before);
});
test("latest blank correction revokes prior count, and foreign users cannot override", () => {
  assert.equal(resolveRepCount(old, [review(old, 15), review(old, null, "2026-12-03")]).value, 14);
  assert.equal(resolveRepCount(old, [review({ ...old, userId: "other" }, 99)]).value, 14);
  assert.equal(resolveRepCount(old, [review(old, 0)]).value, 0);
});
test("cross-version comparisons warn and do not label model changes as improvement", () => {
  const next = { ...current, provenance: { algorithmVersion: "later" }, metrics: { ...current.metrics, maxTorsoDriftDegrees: 1 } };
  const result = compareWithPreviousWorkout(next, [old]);
  assert.equal(result.versionMismatch, true);
  assert.equal(result.changes.maxTorsoDriftDegrees.direction, "changed");
});
test("memory updates preserve creation provenance and do not mutate legacy records", () => {
  const legacy = [{ category: "reminder-preference", value: "更少提醒" }];
  const saved = saveMemory(legacy, { category: "reminder-preference", value: "默认提醒" }, "2026-12-02");
  assert.equal(legacy[0].value, "更少提醒");
  const edited = saveMemory(saved, { category: "reminder-preference", value: "少提醒" }, "2026-12-03");
  assert.equal(edited[0].createdAt, "2026-12-02");
  assert.equal(edited[0].updatedAt, "2026-12-03");
  assert.throws(() => saveMemory([], { category: "unknown", value: "x" }));
});
test("policy uses confirmed count and focus, and deletion returns to defaults", () => {
  const memory = saveMemory([], { category: "training-focus", value: "控制动作节奏" });
  const policy = createSessionPolicy({ recentReports: [old], confirmedReviews: [review(old, 15)], confirmedMemory: memory });
  assert.equal(policy.targetRepCount, 15);
  assert.equal(policy.countSource, "user-confirmed");
  assert.equal(policy.focus, "控制动作节奏");
  assert.notEqual(createSessionPolicy({ confirmedMemory: [] }).focus, policy.focus);
  assert.equal(createSessionPolicy({ recentReports: [old], confirmedReviews: [review(old, 0)] }).targetRepCount, 0);
});
