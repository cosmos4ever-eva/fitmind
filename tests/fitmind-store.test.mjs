import assert from "node:assert/strict";
import test from "node:test";

import { createFitMindStore } from "../fitmind-server/src/store.mjs";

const report = {
  schemaVersion: "motion-report/v1",
  workoutId: "workout-001",
  userId: "local-user",
  exerciseId: "side-lying-tuck-lift-return",
  capturedAt: "2026-11-24T10:00:00.000Z",
  status: "ready",
  metrics: {
    repCount: 8,
    amplitudeRetentionPercent: 82,
    medianPeakKneeAngle: 156,
    maxTorsoDriftDegrees: 8,
    visibilityCoverage: 0.93,
  },
  reviewMoments: [],
  provenance: { source: "fitmind-motion-engine", algorithmVersion: "0.1.0" },
};

test("stores and retrieves an immutable workout report through the store interface", () => {
  const store = createFitMindStore({ filename: ":memory:" });
  store.saveWorkout(report);

  assert.deepEqual(store.getWorkout("workout-001"), report);
  assert.equal(store.listWorkouts("local-user").length, 1);
  store.close();
});

test("allows idempotent replay but refuses to overwrite workout evidence", () => {
  const store = createFitMindStore({ filename: ":memory:" });
  store.saveWorkout(report);
  assert.doesNotThrow(() => store.saveWorkout(report));
  assert.throws(
    () => store.saveWorkout({ ...report, metrics: { ...report.metrics, repCount: 99 } }),
    /immutable/i,
  );
  assert.equal(store.getWorkout(report.workoutId).metrics.repCount, 8);
  store.close();
});

test("keeps proposed long-term memory hidden until the user confirms it", () => {
  const store = createFitMindStore({ filename: ":memory:" });
  const candidate = store.proposeMemory({
    userId: "local-user",
    category: "training-focus",
    value: "优先关注后半段抬腿幅度",
    sourceWorkoutId: null,
  });

  assert.equal(store.getConfirmedMemory("local-user").length, 0);
  assert.throws(() => store.confirmMemory(candidate.id, "wrong-token"), /approval token/i);

  const approvalToken = store.issueApprovalToken(candidate.id);
  store.confirmMemory(candidate.id, approvalToken);
  assert.deepEqual(store.getConfirmedMemory("local-user"), [
    {
      id: candidate.id,
      category: "training-focus",
      value: "优先关注后半段抬腿幅度",
      sourceWorkoutId: null,
    },
  ]);
  store.close();
});

test("expires short-term session turns without promoting them to long-term memory", () => {
  let nowMs = Date.parse("2026-11-24T10:00:00.000Z");
  const store = createFitMindStore({ filename: ":memory:", now: () => nowMs });

  store.appendSessionTurn({
    sessionId: "session-001",
    role: "user",
    content: "这次抬腿是不是比上次低？",
    ttlMs: 60_000,
  });
  assert.equal(store.getSessionTurns("session-001").length, 1);
  assert.equal(store.getConfirmedMemory("local-user").length, 0);

  nowMs += 61_000;
  assert.deepEqual(store.getSessionTurns("session-001"), []);
  store.close();
});
