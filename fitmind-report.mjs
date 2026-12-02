const SCHEMA_VERSION = "motion-report/v1";
const EXERCISE_ID = "side-lying-tuck-lift-return";
const ALGORITHM_VERSION = "0.3.0";
const STATUSES = new Set(["ready", "insufficient-visibility", "insufficient-motion"]);
const REFUSAL_MESSAGES = Object.freeze({
  "insufficient-visibility": "髋、膝和脚踝的稳定可见帧不足一半",
  "insufficient-motion": "没有识别到完整的屈膝、抬腿和回收循环",
});

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

export function createMotionReport({ workoutId, userId, capturedAt, analysis }) {
  const scoreable = analysis?.status === "ready";
  const report = {
    schemaVersion: SCHEMA_VERSION,
    workoutId,
    userId,
    exerciseId: EXERCISE_ID,
    capturedAt,
    status: analysis?.status,
    refusal: scoreable
      ? null
      : {
          code: analysis?.status,
          message: REFUSAL_MESSAGES[analysis?.status] ?? "本次报告不可评分",
        },
    metrics: scoreable
      ? {
          repCount: analysis.repCount,
          amplitudeRetentionPercent: finiteOrNull(analysis.amplitudeRetentionPercent),
          medianPeakKneeAngle: finiteOrNull(analysis.medianPeakKneeAngle),
          maxTorsoDriftDegrees: finiteOrNull(analysis.maxTorsoDriftDegrees),
          visibilityCoverage: finiteOrNull(analysis.visibilityCoverage),
        }
      : {
          repCount: 0,
          amplitudeRetentionPercent: null,
          medianPeakKneeAngle: null,
          maxTorsoDriftDegrees: null,
          visibilityCoverage: finiteOrNull(analysis?.visibilityCoverage),
        },
    reviewMoments: scoreable && Array.isArray(analysis?.reviewMoments)
      ? analysis.reviewMoments.map((moment) => ({ ...moment }))
      : [],
    provenance: {
      source: "fitmind-motion-engine",
      algorithmVersion: ALGORITHM_VERSION,
    },
  };

  const validation = validateMotionReport(report);
  if (!validation.ok) throw new TypeError(validation.errors.join("; "));
  return deepFreeze(report);
}

export function validateMotionReport(report) {
  const errors = [];
  if (!report || typeof report !== "object") return { ok: false, errors: ["Report must be an object"] };
  if (report.schemaVersion !== SCHEMA_VERSION) errors.push("Unsupported schema version");
  if (!report.workoutId || !report.userId) errors.push("workoutId and userId are required");
  if (report.exerciseId !== EXERCISE_ID) errors.push("Unsupported exerciseId");
  if (!STATUSES.has(report.status)) errors.push("Unsupported report status");
  if (!report.metrics || !Number.isInteger(report.metrics.repCount) || report.metrics.repCount < 0) {
    errors.push("repCount must be a non-negative integer");
  }
  if (report.status === "ready") {
    const requiredMetrics = [
      "amplitudeRetentionPercent",
      "medianPeakKneeAngle",
      "maxTorsoDriftDegrees",
      "visibilityCoverage",
    ];
    if (requiredMetrics.some((key) => !Number.isFinite(report.metrics?.[key]))) {
      errors.push("Scoreable report requires complete finite metrics");
    }
    if (report.refusal !== null && report.refusal !== undefined) {
      errors.push("Scoreable report cannot contain a refusal reason");
    }
  }
  if (report.status !== "ready") {
    const scored = ["amplitudeRetentionPercent", "medianPeakKneeAngle", "maxTorsoDriftDegrees"]
      .some((key) => report.metrics?.[key] !== null && report.metrics?.[key] !== undefined);
    if (report.metrics?.repCount !== 0 || scored) errors.push("Refused report cannot contain scored metrics");
    if (report.refusal?.code !== report.status || report.refusal?.message !== REFUSAL_MESSAGES[report.status]) {
      errors.push("Refused report requires a matching refusal reason");
    }
  }
  if (report.provenance?.source !== "fitmind-motion-engine") errors.push("Invalid provenance source");
  return { ok: errors.length === 0, errors };
}
