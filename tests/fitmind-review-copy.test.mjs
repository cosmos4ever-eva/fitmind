import test from "node:test";
import assert from "node:assert/strict";
import { describeMotionReport } from "../fitmind-review-copy.mjs";

test("turns stable motion metrics into plain-language takeaways", () => {
  const copy = describeMotionReport({
    status: "ready",
    repCount: 15,
    amplitudeRetentionPercent: 97,
    maxTorsoDriftDegrees: 4,
  });

  assert.equal(copy.title, "这次练习整体稳定，可以作为个人基线");
  assert.equal(copy.badge, "分析完成");
  assert.match(copy.takeaways[0].title, /15 次/);
  assert.match(copy.takeaways[1].title, /保持稳定/);
  assert.equal(copy.summary, "");
  assert.equal("body" in copy.takeaways[0], false);
  assert.match(copy.nextStep, /个人基线/);
});

test("prioritizes review when amplitude or torso direction changes", () => {
  const copy = describeMotionReport({
    status: "ready",
    repCount: 12,
    amplitudeRetentionPercent: 72,
    maxTorsoDriftDegrees: 11,
  });

  assert.equal(copy.title, "后半程动作一致性下降，建议先放慢节奏");
  assert.equal(copy.summary, "");
  assert.match(copy.takeaways[1].title, /明显下降/);
  assert.match(copy.takeaways[2].title, /稳定性需要留意/);
  assert.match(copy.nextStep, /减少次数/);
});

test("states the single most important change in the main conclusion", () => {
  const amplitude = describeMotionReport({
    status: "ready",
    repCount: 10,
    amplitudeRetentionPercent: 82,
    maxTorsoDriftDegrees: 4,
  });
  const torso = describeMotionReport({
    status: "ready",
    repCount: 10,
    amplitudeRetentionPercent: 96,
    maxTorsoDriftDegrees: 10,
  });

  assert.equal(amplitude.title, "后半程动作幅度开始变小，需要留意");
  assert.equal(amplitude.summary, "");
  assert.equal(torso.title, "这次最需要注意的是上半身稳定性");
  assert.equal(torso.summary, "");
});

test("explains refusal states without exposing technical scores", () => {
  const visibility = describeMotionReport({ status: "insufficient-visibility" });
  const motion = describeMotionReport({ status: "insufficient-motion" });

  assert.equal(visibility.badge, "需要重拍");
  assert.match(visibility.nextStep, /侧面拍摄/);
  assert.equal(motion.badge, "需要换片段");
  assert.match(motion.nextStep, /一个连续动作片段/);
});
