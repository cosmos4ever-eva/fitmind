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

  assert.equal(copy.title, "这次动作整体保持得比较稳定");
  assert.equal(copy.badge, "分析完成");
  assert.match(copy.takeaways[0].title, /15 次/);
  assert.match(copy.takeaways[1].title, /基本保持/);
  assert.match(copy.nextStep, /个人基线/);
});

test("prioritizes review when amplitude or torso direction changes", () => {
  const copy = describeMotionReport({
    status: "ready",
    repCount: 12,
    amplitudeRetentionPercent: 72,
    maxTorsoDriftDegrees: 11,
  });

  assert.equal(copy.title, "后半段抬腿高度明显下降，上半身移动也增多");
  assert.match(copy.summary, /最值得关注的两个变化/);
  assert.match(copy.takeaways[1].title, /下降得比较明显/);
  assert.match(copy.takeaways[2].title, /变化比较明显/);
  assert.match(copy.nextStep, /优先回看后半段/);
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

  assert.equal(amplitude.title, "后半段抬腿高度略有下降");
  assert.match(amplitude.summary, /最主要的变化/);
  assert.equal(torso.title, "上半身有几次明显移动");
  assert.match(torso.summary, /最主要的变化/);
});

test("explains refusal states without exposing technical scores", () => {
  const visibility = describeMotionReport({ status: "insufficient-visibility" });
  const motion = describeMotionReport({ status: "insufficient-motion" });

  assert.equal(visibility.badge, "需要重拍");
  assert.match(visibility.nextStep, /侧面拍摄/);
  assert.equal(motion.badge, "需要换片段");
  assert.match(motion.nextStep, /一个连续动作片段/);
});
