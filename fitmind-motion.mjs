const MIN_VISIBILITY = 0.55;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function angleDegrees(a, vertex, c) {
  const first = { x: a.x - vertex.x, y: a.y - vertex.y };
  const second = { x: c.x - vertex.x, y: c.y - vertex.y };
  const denominator = Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y);
  if (!denominator) return Number.NaN;
  const cosine = Math.min(1, Math.max(-1, (first.x * second.x + first.y * second.y) / denominator));
  return (Math.acos(cosine) * 180) / Math.PI;
}

function legMeasurements(landmarks, indices, torsoScale) {
  const hip = landmarks[indices.hip];
  const knee = landmarks[indices.knee];
  const ankle = landmarks[indices.ankle];
  if (!hip || !knee || !ankle || torsoScale <= 0) {
    return { kneeAngle: Number.NaN, lift: Number.NaN, visibility: 0 };
  }
  return {
    kneeAngle: angleDegrees(hip, knee, ankle),
    lift: (hip.y - ankle.y) / torsoScale,
    visibility: Math.min(hip.visibility ?? 0, knee.visibility ?? 0, ankle.visibility ?? 0),
  };
}

export function sampleFromLandmarks(landmarks, timestampMs) {
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return null;
  const shoulderCenter = midpoint(leftShoulder, rightShoulder);
  const hipCenter = midpoint(leftHip, rightHip);
  const torsoScale = distance(shoulderCenter, hipCenter);
  return {
    timestampMs,
    torsoAngle: (Math.atan2(shoulderCenter.y - hipCenter.y, shoulderCenter.x - hipCenter.x) * 180) / Math.PI,
    left: legMeasurements(landmarks, { hip: 23, knee: 25, ankle: 27 }, torsoScale),
    right: legMeasurements(landmarks, { hip: 24, knee: 26, ankle: 28 }, torsoScale),
  };
}

function percentile(values, ratio) {
  if (!values.length) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
  return sorted[index];
}

function usable(samples, side) {
  return samples.filter((sample) => {
    const leg = sample[side];
    return leg && leg.visibility >= MIN_VISIBILITY && Number.isFinite(leg.kneeAngle) && Number.isFinite(leg.lift);
  });
}

function sideRange(samples, side) {
  const lifts = usable(samples, side).map((sample) => sample[side].lift);
  if (lifts.length < 3) return -Infinity;
  return percentile(lifts, 0.9) - percentile(lifts, 0.1);
}

function chooseActiveSide(samples) {
  return sideRange(samples, "right") > sideRange(samples, "left") ? "right" : "left";
}

function median(values) {
  return percentile(values, 0.5);
}

function segmentReps(samples, side) {
  const raw = usable(samples, side);
  // Offline, centered median filter removes isolated tracking bumps at the
  // 180ms extraction cadence. Never smooth across gaps or sparse samples.
  const valid = raw.map((sample, index) => {
    const before = raw[index - 1], after = raw[index + 1];
    if (!before || !after || sample.timestampMs <= before.timestampMs ||
        after.timestampMs <= sample.timestampMs ||
        sample.timestampMs - before.timestampMs > 220 ||
        after.timestampMs - sample.timestampMs > 220) return sample;
    const lift = median([before[side].lift, sample[side].lift, after[side].lift]);
    return { ...sample, [side]: { ...sample[side], lift } };
  });
  // Use a noise floor plus signal range, rather than a fraction of the
  // preceding rise: a deep starting trough must not merge later repetitions.
  const lifts = valid.map(sample => sample[side].lift);
  const excursion = Math.max(0.15, (percentile(lifts, 0.9) - percentile(lifts, 0.1)) * 0.15);
  const reps = [];
  let trough = null;
  let peak = null;
  let previous = null;
  for (const sample of valid) {
    if (!previous || sample.timestampMs - previous.timestampMs > 1000 ||
        sample.timestampMs <= previous.timestampMs) {
      trough = sample;
      peak = null;
    }
    previous = sample;
    const lift = sample[side].lift;
    if (!peak) {
      if (lift < trough[side].lift) trough = sample;
      if (lift - trough[side].lift >= Math.max(0.08, excursion * 0.5)) peak = sample;
      continue;
    }
    if (lift > peak[side].lift) peak = sample;
    const drop = peak[side].lift - lift;
    // A shallow reversal requires longer temporal support than a large return;
    // short inner tracking bumps must not split one repetition into two.
    const shallowReturn = drop >= Math.max(0.08, excursion * 0.5) &&
      sample.timestampMs - peak.timestampMs >= 720;
    if (drop < excursion && !shallowReturn) continue;
    // A complete rise and return must have temporal support. A one-frame
    // spike, tracking gap, or incomplete rise must not become a repetition.
    if (peak.timestampMs - trough.timestampMs >= 250 &&
        sample.timestampMs - peak.timestampMs >= 180 &&
        sample.timestampMs - trough.timestampMs >= 600 &&
        peak[side].kneeAngle >= 145 && peak[side].lift > 0) {
      reps.push({
        startTimestampMs: trough.timestampMs,
        peakTimestampMs: peak.timestampMs,
        endTimestampMs: sample.timestampMs,
        peakLift: peak[side].lift,
        peakKneeAngle: peak[side].kneeAngle,
        peakTorsoAngle: peak.torsoAngle,
      });
    }
    trough = sample;
    peak = null;
  }
  return reps;
}

export function analyzeWorkout(samples) {
  const activeSide = chooseActiveSide(samples);
  const visibleSampleCount = usable(samples, activeSide).length;
  const visibilityCoverage = samples.length ? visibleSampleCount / samples.length : 0;
  const reps = segmentReps(samples, activeSide);
  const baselineRepCount = reps.length ? Math.min(10, Math.max(1, Math.ceil(reps.length / 2))) : 0;
  const baselinePeakLift = baselineRepCount
    ? median(reps.slice(0, baselineRepCount).map((rep) => rep.peakLift))
    : null;
  const latePeakLift = baselineRepCount
    ? median(reps.slice(-baselineRepCount).map((rep) => rep.peakLift))
    : null;
  const amplitudeRetentionPercent = baselinePeakLift > 0
    ? Math.round((latePeakLift / baselinePeakLift) * 100)
    : null;
  const medianPeakKneeAngle = reps.length
    ? Math.round(median(reps.map((rep) => rep.peakKneeAngle)))
    : null;
  const baselineTorsoAngle = baselineRepCount
    ? median(reps.slice(0, baselineRepCount).map((rep) => rep.peakTorsoAngle))
    : null;
  const mostUnstableRep = baselineTorsoAngle === null
    ? null
    : reps.reduce((mostUnstable, rep, index) => {
        // atan2 wraps at +/-180 degrees; compare the shortest angular distance.
        const delta = rep.peakTorsoAngle - baselineTorsoAngle;
        const drift = Math.abs(((delta + 540) % 360) - 180);
        return !mostUnstable || drift > mostUnstable.drift ? { rep, index, drift } : mostUnstable;
      }, null);
  const maxTorsoDriftDegrees = mostUnstableRep ? Math.round(mostUnstableRep.drift) : null;
  const lowestRep = reps.reduce(
    (lowest, rep, index) => (!lowest || rep.peakLift < lowest.rep.peakLift ? { rep, index } : lowest),
    null,
  );
  const reviewMoments = lowestRep && baselinePeakLift > 0
    ? [{
        kind: "amplitude-drop",
        repNumber: lowestRep.index + 1,
        timestampMs: lowestRep.rep.peakTimestampMs,
        retentionPercent: Math.round((lowestRep.rep.peakLift / baselinePeakLift) * 100),
      }]
    : [];
  if (mostUnstableRep && mostUnstableRep.drift >= 6) {
    reviewMoments.push({
      kind: "torso-drift",
      repNumber: mostUnstableRep.index + 1,
      timestampMs: mostUnstableRep.rep.peakTimestampMs,
      driftDegrees: Math.round(mostUnstableRep.drift),
    });
  }
  return {
    status: visibilityCoverage < 0.5
      ? "insufficient-visibility"
      : reps.length
        ? "ready"
        : "insufficient-motion",
    activeSide,
    visibilityCoverage,
    repCount: reps.length,
    reps,
    baselineRepCount,
    baselinePeakLift,
    latePeakLift,
    amplitudeRetentionPercent,
    medianPeakKneeAngle,
    maxTorsoDriftDegrees,
    reviewMoments,
  };
}
