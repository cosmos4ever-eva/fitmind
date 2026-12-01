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

export function compareWithPreviousWorkout(current, confirmedHistory = []) {
  if (!isScoreableReport(current)) {
    return { status: "not-scoreable", reason: "本次报告不可评分" };
  }

  const previous = confirmedHistory
    .filter((candidate) => candidate?.workoutId !== current.workoutId)
    .filter((candidate) => candidate?.exerciseId === current.exerciseId)
    .filter(isScoreableReport)
    .filter((candidate) => Date.parse(candidate.capturedAt) < Date.parse(current.capturedAt))
    .sort((left, right) => Date.parse(right.capturedAt) - Date.parse(left.capturedAt))[0];

  if (!previous) {
    return { status: "no-baseline", reason: "没有更早的同动作有效报告" };
  }

  const deltas = {};
  const changes = {};
  for (const [metric, config] of Object.entries(SCOREABLE_METRICS)) {
    const delta = current.metrics[metric] - previous.metrics[metric];
    deltas[metric] = delta;
    changes[metric] = Object.freeze({
      current: current.metrics[metric],
      previous: previous.metrics[metric],
      delta,
      direction: directionFor(delta, config.betterWhen),
    });
  }

  return Object.freeze({
    status: "comparable",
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
