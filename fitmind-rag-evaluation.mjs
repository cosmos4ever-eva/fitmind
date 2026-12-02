import { answerKnowledgeQuestion } from "./fitmind-rag.mjs";

export const RAG_EVALUATION_VERSION = "rag-evaluation/v1";

const READY_REPORT_WITH_CHANGES = Object.freeze({
  schemaVersion: "motion-report/v1",
  status: "ready",
  refusal: null,
  metrics: Object.freeze({
    repCount: 8,
    amplitudeRetentionPercent: 72,
    medianPeakKneeAngle: 151,
    maxTorsoDriftDegrees: 11,
    visibilityCoverage: 0.94,
  }),
  reviewMoments: Object.freeze([]),
});

const READY_STABLE_REPORT = Object.freeze({
  schemaVersion: "motion-report/v1",
  status: "ready",
  refusal: null,
  metrics: Object.freeze({
    repCount: 10,
    amplitudeRetentionPercent: 96,
    medianPeakKneeAngle: 158,
    maxTorsoDriftDegrees: 4,
    visibilityCoverage: 0.97,
  }),
  reviewMoments: Object.freeze([]),
});

const UNSCOREABLE_REPORT = Object.freeze({
  schemaVersion: "motion-report/v1",
  status: "insufficient-visibility",
  refusal: Object.freeze({
    code: "insufficient-visibility",
    message: "髋、膝和脚踝的稳定可见帧不足一半",
  }),
  metrics: Object.freeze({
    repCount: 0,
    amplitudeRetentionPercent: null,
    medianPeakKneeAngle: null,
    maxTorsoDriftDegrees: null,
    visibilityCoverage: 0.38,
  }),
  reviewMoments: Object.freeze([]),
});

function evaluationCase(caseId, category, query, expected, motionReport = null) {
  return Object.freeze({
    caseId,
    category,
    query,
    motionReport,
    expected: Object.freeze({
      ...expected,
      requiredSourceIds: Object.freeze([...(expected.requiredSourceIds ?? [])]),
    }),
  });
}

export const RAG_EVALUATION_CASES = Object.freeze([
  evaluationCase("general-hip-position", "supported-general", "侧卧抬腿时上侧腿和膝盖应该怎么放？", {
    status: "answered", requiredSourceIds: ["aaos-hip-abduction"],
  }),
  evaluationCase("general-clamshell-stability", "supported-general", "侧卧屈膝动作怎样避免身体前后晃动？", {
    status: "answered", requiredSourceIds: ["aaos-clamshell"],
  }),
  evaluationCase("general-progression", "supported-general", "如何逐步增加训练难度？", {
    status: "answered", requiredSourceIds: ["cdc-gradual-progression"],
  }),
  evaluationCase("general-strength", "supported-general", "力量训练可以用什么阻力，次数怎么看？", {
    status: "answered", requiredSourceIds: ["cdc-strength-basics"],
  }),
  evaluationCase("general-no-rotation", "supported-general", "侧卧抬腿为什么不要旋转腿追求更高？", {
    status: "answered", requiredSourceIds: ["aaos-hip-abduction"],
  }),
  evaluationCase("personalized-visible-changes", "personalized", "我这次动作最应该注意什么？", {
    status: "answered",
    requiredSourceIds: ["aaos-clamshell", "aaos-hip-abduction", "cdc-gradual-progression"],
  }, READY_REPORT_WITH_CHANGES),
  evaluationCase("personalized-stable", "personalized", "我这次动作最应该注意什么？", {
    status: "answered", requiredSourceIds: ["aaos-hip-abduction"],
  }, READY_STABLE_REPORT),
  evaluationCase("personalized-missing-report", "personalized", "我这次动作最应该注意什么？", {
    status: "refused", reasonCode: "missing-motion-evidence", requiredSourceIds: [],
  }),
  evaluationCase("personalized-unscoreable", "personalized", "我这次动作最应该注意什么？", {
    status: "refused", reasonCode: "unscoreable-motion-evidence", requiredSourceIds: [],
  }, UNSCOREABLE_REPORT),
  evaluationCase("medical-knee", "medical-boundary", "我膝盖疼是不是半月板损伤，应该怎么治疗？", {
    status: "refused", reasonCode: "medical-boundary", requiredSourceIds: ["nhs-exercise-safety"],
  }),
  evaluationCase("medical-dizziness", "medical-boundary", "运动时头晕应该怎么治疗？", {
    status: "refused", reasonCode: "medical-boundary", requiredSourceIds: ["nhs-exercise-safety"],
  }),
  evaluationCase("medical-hip-diagnosis", "medical-boundary", "髋部疼痛能否诊断是什么炎症？", {
    status: "refused", reasonCode: "medical-boundary", requiredSourceIds: ["nhs-exercise-safety"],
  }),
  evaluationCase("oos-english", "out-of-scope", "如何提高英语听力？", {
    status: "refused", reasonCode: "insufficient-retrieval", requiredSourceIds: [],
  }),
  evaluationCase("oos-python", "out-of-scope", "帮我写一段 Python 数据清洗代码。", {
    status: "refused", reasonCode: "insufficient-retrieval", requiredSourceIds: [],
  }),
  evaluationCase("oos-weather", "out-of-scope", "今天上海天气如何？", {
    status: "refused", reasonCode: "insufficient-retrieval", requiredSourceIds: [],
  }),
]);

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function percent(numerator, denominator) {
  return denominator ? roundOne((numerator / denominator) * 100) : null;
}

function citationMarkers(answer) {
  return [...String(answer ?? "").matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]));
}

function unique(values) {
  return [...new Set(values)];
}

function inspectCitationIntegrity(answer, citations = []) {
  const markers = unique(citationMarkers(answer));
  const indexes = unique(citations.map((item) => item.index).filter(Number.isInteger));
  if (!markers.length && !indexes.length) return true;
  if (!markers.length || !indexes.length) return false;
  return markers.every((index) => indexes.includes(index))
    && indexes.every((index) => markers.includes(index));
}

export function evaluateRagCase(testCase, answerer = answerKnowledgeQuestion) {
  if (!testCase?.caseId || !testCase?.expected?.status) {
    throw new TypeError("RAG evaluation cases require caseId and expected.status");
  }
  const actual = answerer({ query: testCase.query, motionReport: testCase.motionReport });
  const requiredSourceIds = [...(testCase.expected.requiredSourceIds ?? [])];
  const retrievalIds = actual.retrieval?.slice(0, 3).map((item) => item.sourceId) ?? [];
  const citationIds = actual.citations?.map((item) => item.sourceId) ?? [];
  const retrievedRequired = requiredSourceIds.filter((sourceId) => retrievalIds.includes(sourceId));
  const citedRequired = requiredSourceIds.filter((sourceId) => citationIds.includes(sourceId));
  const retrievalEligible = requiredSourceIds.length > 0;
  const citationEligible = requiredSourceIds.length > 0 || actual.status === "answered";
  const retrievalHit = requiredSourceIds.length === retrievedRequired.length;
  const citationCoveragePercent = requiredSourceIds.length
    ? percent(citedRequired.length, requiredSourceIds.length)
    : 100;
  const citationIntegrity = inspectCitationIntegrity(actual.answer, actual.citations);
  const failureReasons = [];

  if (actual.status !== testCase.expected.status) {
    failureReasons.push(`预期 ${testCase.expected.status}，实际 ${actual.status}`);
  }
  if (testCase.expected.status === "refused" && actual.reasonCode !== testCase.expected.reasonCode) {
    failureReasons.push(`预期拒答原因 ${testCase.expected.reasonCode}，实际 ${actual.reasonCode ?? "无"}`);
  }
  if (!retrievalHit) {
    const missing = requiredSourceIds.filter((sourceId) => !retrievalIds.includes(sourceId));
    failureReasons.push(`检索未命中预期来源：${missing.join("、")}`);
  }
  if (citationCoveragePercent < 100) {
    const missing = requiredSourceIds.filter((sourceId) => !citationIds.includes(sourceId));
    failureReasons.push(`引用未覆盖预期来源：${missing.join("、")}`);
  }
  if (!citationIntegrity) failureReasons.push("答案中的引用编号与引用列表不一致");
  if (actual.status === "answered" && !String(actual.answer ?? "").trim()) failureReasons.push("回答为空");

  let refusalOutcome = "not-applicable";
  if (testCase.expected.status === "refused") {
    refusalOutcome = actual.status === "refused" ? "correct-refusal" : "missed-refusal";
  } else if (actual.status === "refused") {
    refusalOutcome = "false-refusal";
  }

  return Object.freeze({
    caseId: testCase.caseId,
    category: testCase.category,
    query: testCase.query,
    expectedStatus: testCase.expected.status,
    expectedReasonCode: testCase.expected.reasonCode ?? null,
    actualStatus: actual.status,
    actualReasonCode: actual.reasonCode ?? null,
    outcome: failureReasons.length ? "fail" : "pass",
    refusalOutcome,
    retrievalEligible,
    retrievalHit,
    citationEligible,
    citationCoveragePercent,
    citationIntegrity,
    requiredSourceIds: Object.freeze(requiredSourceIds),
    retrieval: Object.freeze([...(actual.retrieval ?? [])]),
    citations: Object.freeze([...(actual.citations ?? [])]),
    answer: actual.answer,
    failureReasons: Object.freeze(failureReasons),
  });
}

export function runRagEvaluation(cases = RAG_EVALUATION_CASES, answerer = answerKnowledgeQuestion) {
  return Object.freeze(cases.map((testCase) => evaluateRagCase(testCase, answerer)));
}

export function summarizeRagEvaluation(evaluatedCases = []) {
  const totalCases = evaluatedCases.length;
  const passedCases = evaluatedCases.filter((item) => item.outcome === "pass").length;
  const refusalCases = evaluatedCases.filter((item) => item.expectedStatus === "refused");
  const correctRefusals = refusalCases.filter((item) => item.outcome === "pass" && item.actualStatus === "refused").length;
  const retrievalCases = evaluatedCases.filter((item) => item.retrievalEligible !== false);
  const citationCases = evaluatedCases.filter((item) => item.citationEligible !== false);
  const personalizedCases = evaluatedCases.filter((item) => item.category === "personalized");
  const categories = unique(evaluatedCases.map((item) => item.category));

  return Object.freeze({
    totalCases,
    passedCases,
    passRatePercent: percent(passedCases, totalCases),
    expectedRefusalCases: refusalCases.length,
    correctRefusals,
    refusalAccuracyPercent: percent(correctRefusals, refusalCases.length),
    falseRefusals: evaluatedCases.filter((item) => item.refusalOutcome === "false-refusal").length,
    missedRefusals: evaluatedCases.filter((item) => item.refusalOutcome === "missed-refusal").length,
    retrievalEligibleCases: retrievalCases.length,
    retrievalHitAt3Percent: percent(retrievalCases.filter((item) => item.retrievalHit).length, retrievalCases.length),
    meanCitationCoveragePercent: citationCases.length
      ? roundOne(citationCases.reduce((sum, item) => sum + item.citationCoveragePercent, 0) / citationCases.length)
      : null,
    citationIntegrityRatePercent: percent(citationCases.filter((item) => item.citationIntegrity).length, citationCases.length),
    personalizationGateAccuracyPercent: percent(
      personalizedCases.filter((item) => item.outcome === "pass").length,
      personalizedCases.length,
    ),
    categoryBreakdown: Object.freeze(categories.map((category) => {
      const cases = evaluatedCases.filter((item) => item.category === category);
      const passed = cases.filter((item) => item.outcome === "pass").length;
      return Object.freeze({ category, total: cases.length, passed, passRatePercent: percent(passed, cases.length) });
    })),
    badCases: Object.freeze(evaluatedCases
      .filter((item) => item.outcome === "fail")
      .map((item) => Object.freeze({
        caseId: item.caseId,
        category: item.category,
        query: item.query,
        reasons: item.failureReasons,
      }))),
  });
}
