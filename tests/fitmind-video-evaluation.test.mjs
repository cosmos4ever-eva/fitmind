import assert from "node:assert/strict";
import test from "node:test";

import { evaluateVideoCase, summarizeVideoEvaluation } from "../fitmind-video-evaluation.mjs";

function readyReport({ repCount = 8, moments = [] } = {}) {
  return {
    schemaVersion: "motion-report/v1",
    workoutId: "workout-001",
    exerciseId: "side-lying-tuck-lift-return",
    status: "ready",
    metrics: {
      repCount,
      amplitudeRetentionPercent: 86,
      medianPeakKneeAngle: 158,
      maxTorsoDriftDegrees: 6,
      visibilityCoverage: 0.93,
    },
    reviewMoments: moments,
  };
}

test("accepts a scoreable video when repetition and review timing stay within tolerance", () => {
  const result = evaluateVideoCase({
    caseId: "VIDEO-001",
    videoLabel: "侧面完整动作",
    groundTruth: {
      expectedStatus: "ready",
      repCount: 8,
      reviewMomentsMs: [6_000, 12_000],
    },
    report: readyReport({
      repCount: 9,
      moments: [{ timestampMs: 6_400 }, { timestampMs: 11_300 }],
    }),
  });

  assert.equal(result.outcome, "pass");
  assert.equal(result.repAbsoluteError, 1);
  assert.equal(result.reviewMomentMaeMs, 550);
  assert.equal(result.reviewMomentCountMatches, true);
  assert.deepEqual(result.failureReasons, []);
});

test("keeps review-moment count mismatches explicit and JSON serializable", () => {
  const result = evaluateVideoCase({
    caseId: "VIDEO-COUNT-MISMATCH",
    videoLabel: "关键时间点漏检",
    groundTruth: { expectedStatus: "ready", repCount: 8, reviewMomentsMs: [4_000, 9_000] },
    report: readyReport({ repCount: 8, moments: [{ timestampMs: 4_200 }] }),
  });
  const replayed = JSON.parse(JSON.stringify(result));

  assert.equal(result.outcome, "fail");
  assert.equal(replayed.reviewMomentMaeMs, null);
  assert.equal(replayed.reviewMomentCountMatches, false);
  assert.match(replayed.failureReasons.join(" "), /数量/);
});

test("accepts a refusal when a human annotator also marks the video as unscoreable", () => {
  const result = evaluateVideoCase({
    caseId: "VIDEO-002",
    videoLabel: "脚踝持续遮挡",
    groundTruth: {
      expectedStatus: "refuse",
      refusalReason: "关键关节持续不可见",
    },
    report: {
      schemaVersion: "motion-report/v1",
      status: "insufficient-visibility",
      metrics: { repCount: 0, visibilityCoverage: 0.34 },
      reviewMoments: [],
    },
  });

  assert.equal(result.outcome, "pass");
  assert.equal(result.refusalOutcome, "correct-refusal");
  assert.deepEqual(result.failureReasons, []);
});

test("summarizes acceptance metrics and exposes bad cases without hiding refusals", () => {
  const cases = [
    evaluateVideoCase({
      caseId: "PASS-READY",
      videoLabel: "正常动作",
      groundTruth: { expectedStatus: "ready", repCount: 8, reviewMomentsMs: [] },
      report: readyReport({ repCount: 8 }),
    }),
    evaluateVideoCase({
      caseId: "BAD-COUNT",
      videoLabel: "漏检动作",
      groundTruth: { expectedStatus: "ready", repCount: 8, reviewMomentsMs: [] },
      report: readyReport({ repCount: 5 }),
    }),
    evaluateVideoCase({
      caseId: "FALSE-REFUSAL",
      videoLabel: "清晰但被拒绝",
      groundTruth: { expectedStatus: "ready", repCount: 6, reviewMomentsMs: [] },
      report: { status: "insufficient-visibility", metrics: { repCount: 0 }, reviewMoments: [] },
    }),
    evaluateVideoCase({
      caseId: "CORRECT-REFUSAL",
      videoLabel: "遮挡",
      groundTruth: { expectedStatus: "refuse", refusalReason: "脚踝不可见" },
      report: { status: "insufficient-visibility", metrics: { repCount: 0 }, reviewMoments: [] },
    }),
    evaluateVideoCase({
      caseId: "MISSED-REFUSAL",
      videoLabel: "不完整动作却评分",
      groundTruth: { expectedStatus: "refuse", refusalReason: "没有完整动作" },
      report: readyReport({ repCount: 2 }),
    }),
  ];

  const summary = summarizeVideoEvaluation(cases);

  assert.equal(summary.totalCases, 5);
  assert.equal(summary.passedCases, 2);
  assert.equal(summary.passRatePercent, 40);
  assert.equal(summary.falseRefusals, 1);
  assert.equal(summary.missedRefusals, 1);
  assert.equal(summary.meanRepAbsoluteError, 1.5);
  assert.equal(summary.withinOneRepRatePercent, 50);
  assert.deepEqual(summary.badCases.map((item) => item.caseId), ["BAD-COUNT", "FALSE-REFUSAL", "MISSED-REFUSAL"]);
});
