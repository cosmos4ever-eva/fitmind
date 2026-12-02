import assert from "node:assert/strict";
import test from "node:test";

import { analyzeWorkout, sampleFromLandmarks } from "../fitmind-motion.mjs";

test("trunk drift stays small across the atan2 angle boundary", () => {
  const samples = [frame(0, 90, -0.1)];
  [176, -179, 172].forEach((torso, index) => {
    const start = index * 1200;
    samples.push(frame(start + 600, 174, 1, torso), frame(start + 1200, 90, -0.1, torso));
  });
  const report = analyzeWorkout(samples);
  assert.equal(report.repCount, 3);
  assert.equal(report.maxTorsoDriftDegrees, 5);
  assert.ok(!report.reviewMoments.some(moment => moment.kind === "torso-drift"));
});

function frame(timestampMs, kneeAngle, lift, torsoAngle = 0, visibility = 0.95) {
  return {
    timestampMs,
    torsoAngle,
    left: { kneeAngle, lift, visibility },
    right: { kneeAngle: 92, lift: -0.15, visibility: 0.9 },
  };
}

test("accepts sustained shallow returns but not a brief dip of the same size", () => {
  const sustained = [0.8, 0.85, 0.92, 1, 0.99, 0.96, 0.93, 0.9, 0.9, 0.9];
  const brief = [0.8, 0.85, 0.92, 1, 0.99, 0.9, 0.9, 1, 1.1, 1.1];
  const run = values => analyzeWorkout(values.map((lift, i) => frame(i * 180, 170, lift))).repCount;
  assert.equal(run(sustained), 1);
  assert.equal(run(brief), 0);
});

test("separates shallow returns without requiring a fixed fraction of the previous rise", () => {
  const samples = [0, 0.4, 1, 0.9, 0.65, 0.8, 1.1, 0.8, 0.5]
    .map((lift, i) => frame(i * 300, 170, lift));
  const result = analyzeWorkout(samples);
  assert.equal(result.repCount, 2);
  assert.deepEqual(result.reps.map(r => r.peakTimestampMs), [600, 1800]);
});

test("does not split a repetition at a brief internal tracking bump", () => {
  const samples = [0, 0.25, 0.5, 0.8, 1, 0.9, 0.5, 0.3,
    0.56, 0.83, 0.76, 0.48, 0.65, 0.76, 0.78, 0.8, 0.45, 0.05]
    .map((lift, i) => frame(i * 180, 170, lift));
  const result = analyzeWorkout(samples);
  assert.equal(result.repCount, 2);
  assert.ok(result.reps[0].peakTimestampMs >= 540 && result.reps[0].peakTimestampMs <= 900);
  assert.ok(result.reps[1].peakTimestampMs >= 2340 && result.reps[1].peakTimestampMs <= 2700);
});

test("counts lift-return cycles even when the projected knee never reaches 125 degrees", () => {
  const samples = [frame(0, 150, 0.8)];
  [1.8, 1.5, 1.4, 1.7].forEach((peak, index) => {
    const t = index * 2000;
    samples.push(frame(t + 500, 160, 1.1), frame(t + 1000, 175, peak),
      frame(t + 1500, 160, 1.1), frame(t + 2000, 150, 0.8));
  });
  assert.equal(analyzeWorkout(samples).repCount, 4);
});

test("does not count stationary jitter, an unfinished rise, or a rapid spike", () => {
  for (const samples of [
    Array.from({ length: 30 }, (_, i) => frame(i * 180, 170, 1 + (i % 2) * 0.03)),
    [frame(0, 90, 0), frame(500, 160, 0.5), frame(1000, 175, 1)],
    [frame(0, 90, 0), frame(100, 175, 1), frame(200, 90, 0)],
  ]) assert.equal(analyzeWorkout(samples).repCount, 0);
});

test("does not join movements across a long tracking gap", () => {
  const samples = [frame(0, 90, 0), frame(500, 175, 1),
    frame(1000, 170, 0.9, 0, 0.1), frame(5000, 90, 0)];
  assert.equal(analyzeWorkout(samples).repCount, 0);
});

test("counts complete tuck, lift, and return cycles", () => {
  const samples = [
    frame(0, 92, -0.1),
    frame(300, 118, 0.1),
    frame(600, 174, 1.0),
    frame(900, 140, 0.35),
    frame(1200, 90, -0.08),
    frame(1500, 120, 0.12),
    frame(1800, 171, 0.92),
    frame(2100, 138, 0.3),
    frame(2400, 91, -0.1),
  ];

  const report = analyzeWorkout(samples);

  assert.equal(report.status, "ready");
  assert.equal(report.activeSide, "left");
  assert.equal(report.repCount, 2);
  assert.deepEqual(
    report.reps.map((rep) => rep.peakTimestampMs),
    [600, 1800],
  );
});

test("compares later repetitions with an early personal amplitude baseline", () => {
  const peaks = [1, 1.05, 0.98, 0.74, 0.65, 0.6];
  const samples = [frame(0, 90, -0.1)];
  peaks.forEach((peak, index) => {
    const start = index * 1200;
    samples.push(
      frame(start + 300, 122, 0.1),
      frame(start + 600, 172, peak),
      frame(start + 900, 138, 0.28),
      frame(start + 1200, 91, -0.1),
    );
  });

  const report = analyzeWorkout(samples);

  assert.equal(report.repCount, 6);
  assert.equal(report.baselineRepCount, 3);
  assert.ok(report.baselinePeakLift > 0.98 && report.baselinePeakLift < 1.02);
  assert.ok(report.amplitudeRetentionPercent >= 63 && report.amplitudeRetentionPercent <= 66);
  assert.equal(report.reviewMoments[0].kind, "amplitude-drop");
  assert.equal(report.reviewMoments[0].repNumber, 6);
});

test("does not score a video when the moving leg is mostly out of view", () => {
  const samples = Array.from({ length: 12 }, (_, index) => {
    const sample = frame(
      index * 250,
      index % 3 === 1 ? 170 : 92,
      index % 3 === 1 ? 0.9 : -0.1,
      0,
      0.2,
    );
    sample.right.visibility = 0.2;
    return sample;
  });

  const report = analyzeWorkout(samples);

  assert.equal(report.status, "insufficient-visibility");
  assert.equal(report.repCount, 0);
  assert.equal(report.amplitudeRetentionPercent, null);
});

test("turns pose landmarks into scale-normalized leg measurements", () => {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.99 }));
  landmarks[11] = { x: 0.4, y: 0.6, visibility: 0.99 };
  landmarks[12] = { x: 0.6, y: 0.6, visibility: 0.99 };
  landmarks[23] = { x: 0.4, y: 0.8, visibility: 0.95 };
  landmarks[24] = { x: 0.6, y: 0.8, visibility: 0.95 };
  landmarks[25] = { x: 0.45, y: 0.5, visibility: 0.9 };
  landmarks[27] = { x: 0.5, y: 0.2, visibility: 0.88 };
  landmarks[26] = { x: 0.62, y: 0.82, visibility: 0.92 };
  landmarks[28] = { x: 0.64, y: 0.84, visibility: 0.91 };

  const sample = sampleFromLandmarks(landmarks, 1250);

  assert.equal(sample.timestampMs, 1250);
  assert.ok(sample.left.kneeAngle > 170);
  assert.ok(sample.left.lift > 2.9 && sample.left.lift < 3.1);
  assert.equal(sample.left.visibility, 0.88);
  assert.ok(sample.torsoAngle < -89 && sample.torsoAngle > -91);
});

test("reports extension and trunk drift at repetition peaks", () => {
  const peaks = [
    { knee: 172, lift: 1, torso: 0 },
    { knee: 170, lift: 0.98, torso: 1 },
    { knee: 160, lift: 0.92, torso: 8 },
    { knee: 158, lift: 0.9, torso: 10 },
  ];
  const samples = [frame(0, 90, -0.1)];
  peaks.forEach((peak, index) => {
    const start = index * 1200;
    samples.push(
      frame(start + 300, 120, 0.1, peak.torso),
      frame(start + 600, peak.knee, peak.lift, peak.torso),
      frame(start + 900, 138, 0.28, peak.torso),
      frame(start + 1200, 91, -0.1, peak.torso),
    );
  });

  const report = analyzeWorkout(samples);

  assert.equal(report.medianPeakKneeAngle, 170);
  assert.ok(report.maxTorsoDriftDegrees >= 9);
  assert.ok(report.reviewMoments.some((moment) => moment.kind === "torso-drift" && moment.repNumber === 4));
});
