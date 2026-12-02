import assert from "node:assert/strict";
import test from "node:test";

import { createMotionReport, validateMotionReport } from "../fitmind-report.mjs";

test("creates an immutable MotionReport v1 from deterministic analysis", () => {
  const report = createMotionReport({
    workoutId: "workout-001",
    userId: "local-user",
    capturedAt: "2026-11-24T10:00:00.000Z",
    analysis: {
      status: "ready",
      repCount: 8,
      amplitudeRetentionPercent: 82,
      medianPeakKneeAngle: 156,
      maxTorsoDriftDegrees: 8,
      visibilityCoverage: 0.93,
      reviewMoments: [{ timestampMs: 18_200, kind: "amplitude-drop", label: "第 6 次幅度下降" }],
    },
  });

  assert.equal(report.schemaVersion, "motion-report/v1");
  assert.equal(report.exerciseId, "side-lying-tuck-lift-return");
  assert.equal(report.metrics.repCount, 8);
  assert.equal(report.provenance.source, "fitmind-motion-engine");
  assert.equal(report.provenance.algorithmVersion, "0.3.0");
  assert.equal(validateMotionReport(report).ok, true);
  assert.equal(Object.isFrozen(report.metrics), true);
});

test("rejects reports whose claimed metrics are inconsistent with refusal status", () => {
  const invalid = {
    schemaVersion: "motion-report/v1",
    workoutId: "workout-002",
    userId: "local-user",
    exerciseId: "side-lying-tuck-lift-return",
    capturedAt: "2026-11-24T10:00:00.000Z",
    status: "insufficient-visibility",
    metrics: { repCount: 4 },
    reviewMoments: [],
    provenance: { source: "fitmind-motion-engine", algorithmVersion: "0.1.0" },
  };

  const result = validateMotionReport(invalid);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /refused report/i);
});

test("requires complete finite evidence before a report can be scoreable", () => {
  const invalid = createMotionReport;
  assert.throws(() => invalid({
    workoutId: "workout-003",
    userId: "local-user",
    capturedAt: "2026-11-24T10:00:00.000Z",
    analysis: {
      status: "ready",
      repCount: 3,
      amplitudeRetentionPercent: null,
      medianPeakKneeAngle: 150,
      maxTorsoDriftDegrees: 4,
      visibilityCoverage: 0.9,
      reviewMoments: [],
    },
  }), /scoreable report/i);
});

test("records a machine-readable refusal reason without leaking scored metrics", () => {
  const report = createMotionReport({
    workoutId: "workout-004",
    userId: "local-user",
    capturedAt: "2026-11-24T10:00:00.000Z",
    analysis: {
      status: "insufficient-visibility",
      repCount: 4,
      amplitudeRetentionPercent: 73,
      medianPeakKneeAngle: 149,
      maxTorsoDriftDegrees: 9,
      visibilityCoverage: 0.42,
      reviewMoments: [{ timestampMs: 3200, kind: "amplitude-drop" }],
    },
  });

  assert.deepEqual(report.refusal, {
    code: "insufficient-visibility",
    message: "髋、膝和脚踝的稳定可见帧不足一半",
  });
  assert.equal(report.metrics.repCount, 0);
  assert.equal(report.reviewMoments.length, 0);
  assert.equal(validateMotionReport(report).ok, true);
});
