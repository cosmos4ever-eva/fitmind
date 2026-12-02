import test from "node:test";
import assert from "node:assert/strict";

import { answerKnowledgeQuestion, retrieveKnowledge } from "../fitmind-rag.mjs";

const readyReport = {
  schemaVersion: "motion-report/v1",
  status: "ready",
  refusal: null,
  metrics: {
    repCount: 8,
    amplitudeRetentionPercent: 72,
    medianPeakKneeAngle: 151,
    maxTorsoDriftDegrees: 11,
    visibilityCoverage: 0.94,
  },
  reviewMoments: [],
};

test("retrieves official side-lying exercise guidance with an inspectable score", () => {
  const matches = retrieveKnowledge("侧卧抬腿时身体和腿应该怎么放？");
  assert.ok(matches.length > 0);
  assert.equal(matches[0].sourceId, "aaos-hip-abduction");
  assert.ok(matches[0].score > 0);
  assert.ok(matches[0].matchedTerms.length > 0);
});

test("answers supported general questions with numbered citations", () => {
  const result = answerKnowledgeQuestion({ query: "侧卧抬腿动作要注意什么？" });
  assert.equal(result.status, "answered");
  assert.match(result.answer, /\[1\]/);
  assert.ok(result.citations.length >= 1);
  assert.deepEqual(result.citations.map((item) => item.index), result.citations.map((_, index) => index + 1));
  assert.ok(result.citations.every((item) => item.url.startsWith("https://")));
});

test("refuses unrelated questions when retrieval evidence is too weak", () => {
  const result = answerKnowledgeQuestion({ query: "如何提高英语听力？" });
  assert.equal(result.status, "refused");
  assert.equal(result.reasonCode, "insufficient-retrieval");
  assert.equal(result.citations.length, 0);
});

test("refuses diagnosis and treatment while returning a safety source", () => {
  const result = answerKnowledgeQuestion({ query: "我膝盖疼是不是半月板损伤，应该怎么治疗？" });
  assert.equal(result.status, "refused");
  assert.equal(result.reasonCode, "medical-boundary");
  assert.match(result.answer, /不能根据视频或描述判断/);
  assert.equal(result.citations[0].sourceId, "nhs-exercise-safety");
});

test("requires a scoreable motion report for personalized questions", () => {
  const result = answerKnowledgeQuestion({ query: "我这次动作最应该注意什么？" });
  assert.equal(result.status, "refused");
  assert.equal(result.reasonCode, "missing-motion-evidence");
});

test("grounds personalized advice in the report and retrieved sources", () => {
  const result = answerKnowledgeQuestion({
    query: "我这次动作最应该注意什么？",
    motionReport: readyReport,
  });
  assert.equal(result.status, "answered");
  assert.match(result.answer, /本次结构化报告/);
  assert.match(result.answer, /11°/);
  assert.match(result.answer, /72%/);
  assert.ok(result.citations.length >= 2);
  assert.ok(result.retrieval.every((item) => Number.isFinite(item.score)));
});

test("refuses personalization when the motion report itself refused scoring", () => {
  const result = answerKnowledgeQuestion({
    query: "我这次动作最应该注意什么？",
    motionReport: {
      schemaVersion: "motion-report/v1",
      status: "refused",
      refusal: { code: "insufficient-visibility", message: "关键点不可见" },
      metrics: {},
    },
  });
  assert.equal(result.status, "refused");
  assert.equal(result.reasonCode, "unscoreable-motion-evidence");
});
