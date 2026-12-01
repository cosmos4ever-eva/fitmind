import assert from "node:assert/strict";
import test from "node:test";

import { createMockCoachResponse, validateCoachResponse } from "../fitmind-server/src/coach-boundary.mjs";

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

test("rejects coach evidence that changes a motion-engine metric", () => {
  const response = {
    headline: "后半段幅度有所下降",
    evidence: [{ metric: "amplitudeRetentionPercent", value: 95, interpretation: "保持得很好" }],
    nextAction: "下一次保持同一机位，再录一组。",
  };

  const validation = validateCoachResponse({ report, response });
  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /does not match/i);
});

test("rejects medical inference even when the cited metric is correct", () => {
  const response = {
    headline: "你的臀肌激活不足",
    evidence: [{ metric: "amplitudeRetentionPercent", value: 82, interpretation: "说明肌肉没激活" }],
    nextAction: "继续训练。",
  };

  const validation = validateCoachResponse({ report, response });
  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /medical|outcome-claim/i);
});

test("mock coach produces a grounded response and only proposes memory", () => {
  const response = createMockCoachResponse({ report, confirmedMemory: [] });
  const validation = validateCoachResponse({ report, response });

  assert.equal(validation.ok, true);
  assert.equal(response.evidence[0].value, 82);
  assert.equal(response.memoryProposal.category, "training-focus");
  assert.equal("approvalToken" in response.memoryProposal, false);
});
