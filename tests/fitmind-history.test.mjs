import assert from "node:assert/strict";
import test from "node:test";

import { compareWithPreviousWorkout, saveConfirmedWorkout } from "../fitmind-history.mjs";

function report({
  workoutId,
  capturedAt,
  status = "ready",
  repCount = 8,
  retention = 82,
  kneeAngle = 156,
  torsoDrift = 8,
} = {}) {
  return {
    schemaVersion: "motion-report/v1",
    workoutId,
    userId: "local-user",
    exerciseId: "side-lying-tuck-lift-return",
    capturedAt,
    status,
    metrics: status === "ready"
      ? {
          repCount,
          amplitudeRetentionPercent: retention,
          medianPeakKneeAngle: kneeAngle,
          maxTorsoDriftDegrees: torsoDrift,
          visibilityCoverage: 0.94,
        }
      : {
          repCount: 0,
          amplitudeRetentionPercent: null,
          medianPeakKneeAngle: null,
          maxTorsoDriftDegrees: null,
          visibilityCoverage: 0.3,
        },
    reviewMoments: [],
    provenance: { source: "fitmind-motion-engine", algorithmVersion: "0.1.0" },
  };
}

test("compares a ready workout with the newest confirmed workout for the same exercise", () => {
  const current = report({
    workoutId: "current",
    capturedAt: "2026-11-30T10:00:00.000Z",
    repCount: 9,
    retention: 89,
    kneeAngle: 160,
    torsoDrift: 5,
  });
  const older = report({
    workoutId: "older",
    capturedAt: "2026-11-28T10:00:00.000Z",
    repCount: 7,
    retention: 75,
    kneeAngle: 150,
    torsoDrift: 11,
  });
  const latest = report({
    workoutId: "latest",
    capturedAt: "2026-11-29T10:00:00.000Z",
    repCount: 8,
    retention: 82,
    kneeAngle: 156,
    torsoDrift: 8,
  });

  const comparison = compareWithPreviousWorkout(current, [older, latest]);

  assert.equal(comparison.status, "comparable");
  assert.equal(comparison.previousWorkoutId, "latest");
  assert.deepEqual(comparison.deltas, {
    repCount: 1,
    amplitudeRetentionPercent: 7,
    medianPeakKneeAngle: 4,
    maxTorsoDriftDegrees: -3,
  });
  assert.equal(comparison.changes.amplitudeRetentionPercent.direction, "improved");
  assert.equal(comparison.changes.maxTorsoDriftDegrees.direction, "improved");
  assert.equal(comparison.changes.repCount.direction, "changed");
  assert.equal(comparison.changes.medianPeakKneeAngle.direction, "changed");
});

test("refuses comparison when there is no earlier scoreable workout", () => {
  const current = report({ workoutId: "current", capturedAt: "2026-11-30T10:00:00.000Z" });
  const refused = report({
    workoutId: "refused",
    capturedAt: "2026-11-29T10:00:00.000Z",
    status: "insufficient-visibility",
  });

  assert.deepEqual(compareWithPreviousWorkout(current, [refused]), {
    status: "no-baseline",
    reason: "没有更早的同动作有效报告",
  });
});

test("stores complete confirmed reports idempotently and keeps the newest twenty", () => {
  const existing = Array.from({ length: 20 }, (_, index) => report({
    workoutId: `old-${index}`,
    capturedAt: new Date(Date.UTC(2026, 9, index + 1)).toISOString(),
  }));
  const current = report({ workoutId: "current", capturedAt: "2026-11-30T10:00:00.000Z" });

  const saved = saveConfirmedWorkout(existing, current);
  const replayed = saveConfirmedWorkout(saved, current);

  assert.equal(saved.length, 20);
  assert.equal(saved[0], current);
  assert.equal(replayed.length, 20);
  assert.equal(replayed.filter((item) => item.workoutId === "current").length, 1);
  assert.equal(replayed.every((item) => item.schemaVersion === "motion-report/v1"), true);
});
import { workoutTrend } from '../fitmind-history.mjs';
test('trend excludes other users, exercises, versions and invalid dates; respects corrections', () => {
  const a=report({workoutId:'a',capturedAt:'2026-11-29T10:00:00Z'});
  const b=report({workoutId:'b',capturedAt:'2026-11-30T10:00:00Z'});
  const wrongUser={...a,userId:'other'};
  const wrongExercise={...a,exerciseId:'other'};
  const wrongVersion={...a,provenance:{algorithmVersion:'other'}};
  const badDate={...a,capturedAt:'invalid'};
  const reviews=[{schemaVersion:'fitmind-review/v2',report:a,correction:{source:'user',actualRepCount:15},recordedAt:'2026-12-01T00:00:00Z'}];
  const series=workoutTrend([b,wrongUser,wrongExercise,wrongVersion,badDate,a],reviews,b);
  assert.deepEqual(series.map(p=>p.workoutId),['a','b']);
  assert.equal(series[0].count.value,15);
  assert.equal(series[0].count.original,8);
  assert.equal(workoutTrend([{...a,provenance:{}}]).length,0);
});
