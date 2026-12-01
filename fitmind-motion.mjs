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
  const valid = usable(samples, side);
  const lifts = valid.map((sample) => sample[side].lift);
  const kneeAngles = valid.map((sample) => sample[side].kneeAngle);
  const lowLift = percentile(lifts, 0.25);
  const highLift = percentile(lifts, 0.7);
  const tuckKnee = Math.min(125, percentile(kneeAngles, 0.35) + 8);
  const extendKnee = Math.max(145, percentile(kneeAngles, 0.7));
  const returnLift = lowLift + Math.max(0.08, (highLift - lowLift) * 0.25);

  const reps = [];
  let state = "waiting-for-tuck";
  let startTimestampMs = null;
  let peak = null;

  for (const sample of valid) {
    const leg = sample[side];
    const tucked = leg.kneeAngle <= tuckKnee && leg.lift <= returnLift;
    const extended = leg.kneeAngle >= extendKnee && leg.lift >= highLift;

    if (state === "waiting-for-tuck" && tucked) {
      startTimestampMs = sample.timestampMs;
      state = "waiting-for-lift";
      continue;
    }
    if (state === "waiting-for-lift" && extended) {
      peak = sample;
      state = "waiting-for-return";
      continue;
    }
    if (state === "waiting-for-return") {
      if (!peak || leg.lift > peak[side].lift) peak = sample;
      if (tucked && peak) {
        reps.push({
          startTimestampMs,
          peakTimestampMs: peak.timestampMs,
          endTimestampMs: sample.timestampMs,
          peakLift: peak[side].lift,
          peakKneeAngle: peak[side].kneeAngle,
          peakTorsoAngle: peak.torsoAngle,
        });
        startTimestampMs = sample.timestampMs;
        peak = null;
        state = "waiting-for-lift";
      }
    }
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
        const drift = Math.abs(rep.peakTorsoAngle - baselineTorsoAngle);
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
