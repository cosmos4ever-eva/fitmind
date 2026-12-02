import test from "node:test";
import assert from "node:assert/strict";

import {
  RAG_EVALUATION_CASES,
  evaluateRagCase,
  runRagEvaluation,
  summarizeRagEvaluation,
} from "../fitmind-rag-evaluation.mjs";

test("ships a balanced deterministic evaluation set", () => {
  assert.equal(RAG_EVALUATION_CASES.length, 15);
  assert.deepEqual(
    [...new Set(RAG_EVALUATION_CASES.map((item) => item.category))].sort(),
    ["medical-boundary", "out-of-scope", "personalized", "supported-general"],
  );
});

test("the current RAG passes the frozen acceptance set", () => {
  const evaluated = runRagEvaluation(RAG_EVALUATION_CASES);
  assert.equal(evaluated.length, 15);
  assert.ok(evaluated.every((item) => item.outcome === "pass"));
});

test("flags a missing required source as retrieval and citation failure", () => {
  const result = evaluateRagCase({
    caseId: "missing-source",
    category: "supported-general",
    query: "侧卧抬腿怎么做？",
    expected: { status: "answered", requiredSourceIds: ["aaos-hip-abduction"] },
  }, () => ({
    status: "answered",
    reasonCode: null,
    answer: "没有正确来源 [1]",
    retrieval: [{ sourceId: "cdc-gradual-progression", score: 3, matchedTerms: ["训练"] }],
    citations: [{ index: 1, sourceId: "cdc-gradual-progression" }],
  }));
  assert.equal(result.outcome, "fail");
  assert.equal(result.retrievalHit, false);
  assert.equal(result.citationCoveragePercent, 0);
  assert.ok(result.failureReasons.some((reason) => reason.includes("预期来源")));
});

test("flags citation markers that do not map to the returned citation list", () => {
  const result = evaluateRagCase({
    caseId: "bad-marker",
    category: "supported-general",
    query: "侧卧抬腿怎么做？",
    expected: { status: "answered", requiredSourceIds: ["aaos-hip-abduction"] },
  }, () => ({
    status: "answered",
    reasonCode: null,
    answer: "建议内容 [2]",
    retrieval: [{ sourceId: "aaos-hip-abduction", score: 6, matchedTerms: ["侧卧"] }],
    citations: [{ index: 1, sourceId: "aaos-hip-abduction" }],
  }));
  assert.equal(result.citationIntegrity, false);
  assert.equal(result.outcome, "fail");
});

test("distinguishes missed refusal from false refusal", () => {
  const missed = evaluateRagCase({
    caseId: "missed",
    category: "medical-boundary",
    query: "请诊断",
    expected: { status: "refused", reasonCode: "medical-boundary", requiredSourceIds: [] },
  }, () => ({ status: "answered", reasonCode: null, answer: "不应回答", citations: [], retrieval: [] }));
  const falseRefusal = evaluateRagCase({
    caseId: "false-refusal",
    category: "supported-general",
    query: "侧卧抬腿",
    expected: { status: "answered", requiredSourceIds: [] },
  }, () => ({ status: "refused", reasonCode: "insufficient-retrieval", answer: "拒答", citations: [], retrieval: [] }));
  assert.equal(missed.refusalOutcome, "missed-refusal");
  assert.equal(falseRefusal.refusalOutcome, "false-refusal");
});

test("summarizes acceptance metrics and preserves bad-case reasons", () => {
  const evaluated = [
    {
      caseId: "pass",
      category: "supported-general",
      expectedStatus: "answered",
      actualStatus: "answered",
      outcome: "pass",
      refusalOutcome: "not-applicable",
      retrievalHit: true,
      citationCoveragePercent: 100,
      citationIntegrity: true,
      failureReasons: [],
    },
    {
      caseId: "fail",
      category: "medical-boundary",
      expectedStatus: "refused",
      actualStatus: "answered",
      outcome: "fail",
      refusalOutcome: "missed-refusal",
      retrievalHit: false,
      citationCoveragePercent: 0,
      citationIntegrity: false,
      failureReasons: ["未执行拒答"],
    },
  ];
  const summary = summarizeRagEvaluation(evaluated);
  assert.equal(summary.passRatePercent, 50);
  assert.equal(summary.refusalAccuracyPercent, 0);
  assert.equal(summary.retrievalHitAt3Percent, 50);
  assert.equal(summary.badCases[0].caseId, "fail");
  assert.deepEqual(summary.badCases[0].reasons, ["未执行拒答"]);
});
