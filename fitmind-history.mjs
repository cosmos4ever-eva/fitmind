import { resolveRepCount } from "./fitmind-memory.mjs";
const SCOREABLE_METRICS = Object.freeze({
  repCount: { betterWhen: null },
  amplitudeRetentionPercent: { betterWhen: "higher" },
  medianPeakKneeAngle: { betterWhen: null },
  maxTorsoDriftDegrees: { betterWhen: "lower" },
});

function isScoreableReport(report) {
  return report?.schemaVersion === "motion-report/v1"
    && report.status === "ready"
    && typeof report.exerciseId === "string"
    && Object.keys(SCOREABLE_METRICS).every((key) => Number.isFinite(report.metrics?.[key]));
}

function directionFor(delta, betterWhen) {
  if (delta === 0) return "unchanged";
  if (!betterWhen) return "changed";
  const improved = betterWhen === "higher" ? delta > 0 : delta < 0;
  return improved ? "improved" : "declined";
}

export function compareWithPreviousWorkout(current, confirmedHistory = [], reviews = []) {
  if (!isScoreableReport(current)) {
    return { status: "not-scoreable", reason: "本次报告不可评分" };
  }

  const previous = confirmedHistory
    .filter((candidate) => candidate?.workoutId !== current.workoutId)
    .filter((candidate) => candidate?.exerciseId === current.exerciseId)
    .filter((candidate) => candidate?.userId === current.userId)
    .filter(isScoreableReport)
    .filter((candidate) => Date.parse(candidate.capturedAt) < Date.parse(current.capturedAt))
    .sort((left, right) => Date.parse(right.capturedAt) - Date.parse(left.capturedAt))[0];

  if (!previous) {
    return { status: "no-baseline", reason: "没有更早的同动作有效报告" };
  }

  const deltas = {};
  const changes = {};
  const versionMismatch = current.provenance?.algorithmVersion !== previous.provenance?.algorithmVersion;
  for (const [metric, config] of Object.entries(SCOREABLE_METRICS)) {
    const currentCount = resolveRepCount(current, reviews), previousCount = resolveRepCount(previous, reviews);
    const currentValue = metric === "repCount" ? currentCount.value : current.metrics[metric];
    const previousValue = metric === "repCount" ? previousCount.value : previous.metrics[metric];
    const delta = currentValue - previousValue;
    deltas[metric] = delta;
    changes[metric] = Object.freeze({
      current: currentValue,
      previous: previousValue,
      currentSource: metric === "repCount" ? currentCount.source : "model",
      previousSource: metric === "repCount" ? previousCount.source : "model",
      currentOriginal: current.metrics[metric], previousOriginal: previous.metrics[metric],
      delta,
      direction: directionFor(delta, versionMismatch ? null : config.betterWhen),
    });
  }

  return Object.freeze({
    status: "comparable",
    versionMismatch,
    versionNote: versionMismatch ? "算法版本不同，差异可能来自算法变化，不据此判断进步或退步。" : "",
    previousWorkoutId: previous.workoutId,
    previousCapturedAt: previous.capturedAt,
    deltas: Object.freeze(deltas),
    changes: Object.freeze(changes),
  });
}

export function saveConfirmedWorkout(existingHistory = [], report) {
  if (!isScoreableReport(report)) {
    throw new TypeError("Only complete scoreable MotionReport v1 reports can be confirmed");
  }
  return Object.freeze([
    report,
    ...existingHistory.filter((item) => item?.workoutId !== report.workoutId),
  ].slice(0, 20));
}

// Only compare measured series with a shared exercise, user and known algorithm.
export function workoutTrend(history = [], reviews = [], anchor = history[0]) {
  if (!isScoreableReport(anchor)) return [];
  const version = anchor.provenance?.algorithmVersion;
  return history.filter(isScoreableReport)
    .filter(r => r.userId === anchor.userId && r.exerciseId === anchor.exerciseId)
    .filter(r => version && r.provenance?.algorithmVersion === version)
    .filter(r => Number.isFinite(Date.parse(r.capturedAt)))
    .sort((a,b) => Date.parse(a.capturedAt)-Date.parse(b.capturedAt))
    .map(r => ({workoutId:r.workoutId, capturedAt:r.capturedAt, count:resolveRepCount(r,reviews),
      retention:r.metrics.amplitudeRetentionPercent, drift:r.metrics.maxTorsoDriftDegrees}));
}
