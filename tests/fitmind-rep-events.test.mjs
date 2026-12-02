import assert from "node:assert/strict";
import test from "node:test";
import { compareRepPeaks } from "../fitmind-video-evaluation.mjs";

test("equal counts cannot hide a missed repetition and an extra event", () => {
  const result = compareRepPeaks([1000, 3000, 5000], [1000, 5000, 6000], 500);
  assert.equal(result.pass, false);
  assert.deepEqual(result.missedTimes, [3000]);
  assert.deepEqual(result.extraTimes, [6000]);
});

test("peak matching is one-to-one and permits bounded annotation uncertainty", () => {
  const result = compareRepPeaks([3000, 1000], [1200, 2800], 500);
  assert.equal(result.pass, true);
  assert.equal(result.maeMs, 200);
  assert.deepEqual(compareRepPeaks([1000], [900, 1100], 500).extraTimes, [1100]);
  assert.deepEqual(compareRepPeaks([1000], []).missedTimes, [1000]);
  assert.throws(() => compareRepPeaks([NaN], []), TypeError);
});
