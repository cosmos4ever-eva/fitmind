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

  assert.equal(copy.title, "这次有几个片段值得回看");
  assert.match(copy.takeaways[1].title, /下降得比较明显/);
  assert.match(copy.takeaways[2].title, /变化比较明显/);
  assert.match(copy.nextStep, /回看/);
});

test("explains refusal states without exposing technical scores", () => {
  const visibility = describeMotionReport({ status: "insufficient-visibility" });
  const motion = describeMotionReport({ status: "insufficient-motion" });

  assert.equal(visibility.badge, "需要重拍");
  assert.match(visibility.nextStep, /侧面拍摄/);
  assert.equal(motion.badge, "需要换片段");
  assert.match(motion.nextStep, /一个连续动作片段/);
});
