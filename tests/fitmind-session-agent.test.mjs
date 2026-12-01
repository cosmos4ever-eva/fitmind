import assert from "node:assert/strict";
import test from "node:test";

import {
  createPostWorkoutDecision,
  createSessionPolicy,
  evaluateReminderPolicy,
} from "../fitmind-session-agent.mjs";

test("waits for three consecutive amplitude drops before issuing one cue", () => {
  const reps = [1, 1.02, 0.98, 0.82, 0.8, 0.79].map((peakLift, index) => ({
    peakLift,
    peakTimestampMs: index * 8_000,
  }));

  const result = evaluateReminderPolicy({
    reps,
    baselineRepCount: 3,
    policy: {
      amplitudeThresholdPercent: 85,
      consecutiveDeviations: 3,
      cooldownMs: 20_000,
      cueText: "慢一点，回到刚才的高度。",
    },
  });

  assert.equal(result.reminders.length, 1);
  assert.equal(result.reminders[0].repNumber, 6);
  assert.equal(result.reminders[0].cueText, "慢一点，回到刚才的高度。");
});

test("suppresses repeated cues until the cooldown has elapsed", () => {
  const reps = [1, 1, 1, 0.8, 0.79, 0.78, 0.77, 0.76, 0.75, 0.74, 0.73, 0.72]
    .map((peakLift, index) => ({ peakLift, peakTimestampMs: index * 4_000 }));

  const result = evaluateReminderPolicy({
    reps,
    baselineRepCount: 3,
    policy: {
      amplitudeThresholdPercent: 85,
      consecutiveDeviations: 3,
      cooldownMs: 20_000,
      cueText: "慢一点。",
    },
  });

  assert.deepEqual(result.reminders.map((event) => event.repNumber), [6, 11]);
});

test("uses confirmed history to reduce the next target without changing motion evidence", () => {
  const policy = createSessionPolicy({
    recentReports: [{
      status: "ready",
      metrics: { repCount: 20, amplitudeRetentionPercent: 72 },
    }],
    confirmedMemory: [{ category: "reminder-preference", value: "更少提醒" }],
  });

  assert.equal(policy.targetRepCount, 18);
  assert.equal(policy.consecutiveDeviations, 4);
  assert.equal(policy.cooldownMs, 25_000);
  assert.match(policy.rationale, /上次|历史/);
});

test("post-workout agent cites sensor evidence and proposes rather than silently saving memory", () => {
  const decision = createPostWorkoutDecision({
    analysis: { status: "ready", repCount: 20, amplitudeRetentionPercent: 72 },
    reminders: [{ repNumber: 18, retentionPercent: 70 }],
  });

  assert.equal(decision.evidence.amplitudeRetentionPercent, 72);
  assert.equal(decision.nextTargetRepCount, 18);
  assert.equal(decision.memoryProposal.status, "proposed");
  assert.equal("confirmed" in decision.memoryProposal, false);
});
