import test from "node:test";
import assert from "node:assert/strict";
import { createReviewRecord } from "../fitmind-review.mjs";

const report = { workoutId: "test", metrics: { repCount: 14 } };
test("user corrections preserve the original prediction and isolate the saved snapshot", () => {
  const result = createReviewRecord({ report, actualCount: "15", durationSeconds: 45,
    events: [{ kind: "missed", timestampMs: 34000 }], accuracy: "partial" });
  assert.equal(result.report.metrics.repCount, 14);
  assert.equal(result.correction.actualRepCount, 15);
  assert.equal(result.correction.events[0].source, "user");
  result.report.metrics.repCount = 1;
  assert.equal(report.metrics.repCount, 14);
});
test("blank corrections remain unknown while zero is a valid user count", () => {
  assert.equal(createReviewRecord({ report }).correction.actualRepCount, null);
  assert.equal(createReviewRecord({ report, actualCount: "0" }).correction.actualRepCount, 0);
});
test("rejects invalid counts and events outside the video", () => {
  for (const actualCount of ["-1", "1.5", "1000", "abc"])
    assert.throws(() => createReviewRecord({ report, actualCount }), TypeError);
  assert.throws(() => createReviewRecord({ report, durationSeconds: 5,
    events: [{ kind: "missed", timestampMs: 6000 }] }), TypeError);
  assert.throws(() => createReviewRecord({ report: null }), TypeError);
});
