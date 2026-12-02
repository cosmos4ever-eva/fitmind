import test from "node:test";
import assert from "node:assert/strict";
import { analyzeVideoFrames } from "../fitmind-pose.mjs";

class Video extends EventTarget {
  duration = 0.55;
  readyState = 4;
  seeking = false;
  time = 0;
  pause() {}
  get currentTime() { return this.time; }
  set currentTime(value) {
    this.time = value;
    this.seeking = true;
    queueMicrotask(() => {
      this.seeking = false;
      this.dispatchEvent(new Event("seeked"));
    });
  }
}

test("samples decoded frames on a fixed timeline and retains missing detections", async () => {
  const video = new Video(), timestamps = [];
  const detector = { detectForVideo(input, time) {
    assert.equal(input.seeking, false);
    assert.equal(input.currentTime * 1000, time);
    timestamps.push(time);
    return { landmarks: [] };
  } };
  const samples = await analyzeVideoFrames(video, detector);
  assert.deepEqual(timestamps, [0, 180, 360, 540]);
  assert.equal(samples.length, 4);
  assert.ok(samples.every(s => s.left.visibility === 0));
});

test("cancellation stops frame extraction before another inference", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(analyzeVideoFrames(new Video(), {
    detectForVideo() { calls++; controller.abort(); return {}; },
  }, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(calls, 1);
});
