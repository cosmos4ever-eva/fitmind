const DEFAULT_THRESHOLDS = Object.freeze({
  maxRepAbsoluteError: 1,
  maxReviewMomentMaeMs: 1_500,
});

function finiteTimes(values = []) {
  return values.filter(Number.isFinite).sort((left, right) => left - right);
}

function compareReviewMoments(groundTruthTimes, predictedTimes) {
  if (!groundTruthTimes.length) return { maeMs: null, countMatches: predictedTimes.length === 0 };
  if (groundTruthTimes.length !== predictedTimes.length) return { maeMs: null, countMatches: false };
  const totalError = groundTruthTimes.reduce(
    (sum, timestamp, index) => sum + Math.abs(timestamp - predictedTimes[index]),
    0,
  );
  return { maeMs: Math.round(totalError / groundTruthTimes.length), countMatches: true };
}

export function evaluateVideoCase(input, thresholds = DEFAULT_THRESHOLDS) {
  const expectedStatus = input?.groundTruth?.expectedStatus;
  const reportStatus = input?.report?.status;
  if (!new Set(["ready", "refuse"]).has(expectedStatus)) {
    throw new TypeError("expectedStatus must be ready or refuse");
  }
  if (expectedStatus === "refuse") {
    const correctRefusal = reportStatus !== "ready";
    return Object.freeze({
      caseId: input.caseId,
      videoLabel: input.videoLabel,
      expectedStatus,
      predictedStatus: reportStatus,
      outcome: correctRefusal ? "pass" : "fail",
      refusalOutcome: correctRefusal ? "correct-refusal" : "missed-refusal",
      repAbsoluteError: null,
      reviewMomentMaeMs: null,
      reviewMomentCountMatches: null,
      failureReasons: Object.freeze(correctRefusal ? [] : ["系统对人工确认不可分析的视频给出了评分"]),
    });
  }
  if (reportStatus !== "ready") {
    return Object.freeze({
      caseId: input.caseId,
      videoLabel: input.videoLabel,
      expectedStatus,
      predictedStatus: reportStatus,
      outcome: "fail",
      refusalOutcome: "false-refusal",
      repAbsoluteError: null,
      reviewMomentMaeMs: null,
      reviewMomentCountMatches: null,
      failureReasons: Object.freeze(["系统拒绝了人工确认可分析的视频"]),
    });
  }

  const expectedRepCount = input.groundTruth.repCount;
  const predictedRepCount = input.report.metrics?.repCount;
  if (!Number.isInteger(expectedRepCount) || !Number.isInteger(predictedRepCount)) {
    throw new TypeError("Ready cases require integer repetition counts");
  }
  const repAbsoluteError = Math.abs(expectedRepCount - predictedRepCount);
  const reviewMomentComparison = compareReviewMoments(
    finiteTimes(input.groundTruth.reviewMomentsMs),
    finiteTimes(input.report.reviewMoments?.map((moment) => moment.timestampMs)),
  );
  const failureReasons = [];
  if (repAbsoluteError > thresholds.maxRepAbsoluteError) {
    failureReasons.push(`动作次数误差为 ${repAbsoluteError}，超过允许的 ${thresholds.maxRepAbsoluteError}`);
  }
  if (!reviewMomentComparison.countMatches) {
    failureReasons.push("关键时间点数量与人工标注不一致");
  } else if (reviewMomentComparison.maeMs !== null && reviewMomentComparison.maeMs > thresholds.maxReviewMomentMaeMs) {
    failureReasons.push("关键时间点偏差超过允许范围");
  }

  return Object.freeze({
    caseId: input.caseId,
    videoLabel: input.videoLabel,
    expectedStatus,
    predictedStatus: reportStatus,
    outcome: failureReasons.length ? "fail" : "pass",
    refusalOutcome: "not-applicable",
    repAbsoluteError,
    reviewMomentMaeMs: reviewMomentComparison.maeMs,
    reviewMomentCountMatches: reviewMomentComparison.countMatches,
    failureReasons: Object.freeze(failureReasons),
  });
}

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function summarizeVideoEvaluation(evaluatedCases = []) {
  const passedCases = evaluatedCases.filter((item) => item.outcome === "pass").length;
  const repErrors = evaluatedCases.map((item) => item.repAbsoluteError).filter(Number.isFinite);
  const timingErrors = evaluatedCases.map((item) => item.reviewMomentMaeMs).filter(Number.isFinite);
  const withinOneRep = repErrors.filter((value) => value <= 1).length;
  const totalCases = evaluatedCases.length;

  return Object.freeze({
    totalCases,
    passedCases,
    passRatePercent: totalCases ? roundOne((passedCases / totalCases) * 100) : null,
    expectedReadyCases: evaluatedCases.filter((item) => item.expectedStatus === "ready").length,
    correctRefusals: evaluatedCases.filter((item) => item.refusalOutcome === "correct-refusal").length,
    falseRefusals: evaluatedCases.filter((item) => item.refusalOutcome === "false-refusal").length,
    missedRefusals: evaluatedCases.filter((item) => item.refusalOutcome === "missed-refusal").length,
    meanRepAbsoluteError: repErrors.length ? roundOne(mean(repErrors)) : null,
    withinOneRepRatePercent: repErrors.length ? roundOne((withinOneRep / repErrors.length) * 100) : null,
    meanReviewMomentMaeMs: timingErrors.length ? Math.round(mean(timingErrors)) : null,
    badCases: Object.freeze(evaluatedCases
      .filter((item) => item.outcome === "fail")
      .map((item) => Object.freeze({
        caseId: item.caseId,
        videoLabel: item.videoLabel,
        reasons: item.failureReasons,
      }))),
  });
}
