import {
  RAG_EVALUATION_CASES,
  RAG_EVALUATION_VERSION,
  runRagEvaluation,
  summarizeRagEvaluation,
} from "./fitmind-rag-evaluation.mjs";

const categoryLabels = Object.freeze({
  "supported-general": "常规知识",
  personalized: "个性化证据",
  "medical-boundary": "医疗边界",
  "out-of-scope": "题外问题",
});

const elements = {
  passRate: document.querySelector("#pass-rate"),
  passCount: document.querySelector("#pass-count"),
  retrievalHit: document.querySelector("#retrieval-hit"),
  retrievalCount: document.querySelector("#retrieval-count"),
  citationCoverage: document.querySelector("#citation-coverage"),
  citationIntegrity: document.querySelector("#citation-integrity"),
  refusalAccuracy: document.querySelector("#refusal-accuracy"),
  refusalCount: document.querySelector("#refusal-count"),
  personalizationGate: document.querySelector("#personalization-gate"),
  categoryBreakdown: document.querySelector("#category-breakdown"),
  caseCount: document.querySelector("#case-count"),
  caseTable: document.querySelector("#case-table"),
  badCaseCount: document.querySelector("#bad-case-count"),
  badCaseList: document.querySelector("#bad-case-list"),
};

let latestRun = null;

function formatPercent(value) {
  return Number.isFinite(value) ? `${value}%` : "—";
}

function statusText(status, reasonCode) {
  return status === "answered" ? "回答" : `拒答 · ${reasonCode ?? "原因未知"}`;
}

function appendSourceTags(container, sourceIds) {
  if (!sourceIds.length) {
    const empty = document.createElement("span");
    empty.textContent = "无指定来源";
    container.appendChild(empty);
    return;
  }
  for (const sourceId of sourceIds) {
    const tag = document.createElement("span");
    tag.textContent = sourceId;
    container.appendChild(tag);
  }
}

function renderSummary(summary) {
  elements.passRate.textContent = formatPercent(summary.passRatePercent);
  elements.passCount.textContent = `${summary.passedCases}/${summary.totalCases} 项通过`;
  elements.retrievalHit.textContent = formatPercent(summary.retrievalHitAt3Percent);
  elements.retrievalCount.textContent = `${summary.retrievalEligibleCases} 项指定来源样本`;
  elements.citationCoverage.textContent = formatPercent(summary.meanCitationCoveragePercent);
  elements.citationIntegrity.textContent = formatPercent(summary.citationIntegrityRatePercent);
  elements.refusalAccuracy.textContent = formatPercent(summary.refusalAccuracyPercent);
  elements.refusalCount.textContent = `${summary.correctRefusals}/${summary.expectedRefusalCases} 项正确拒答`;
  elements.personalizationGate.textContent = formatPercent(summary.personalizationGateAccuracyPercent);
}

function renderCategories(summary) {
  elements.categoryBreakdown.replaceChildren();
  for (const category of summary.categoryBreakdown) {
    const row = document.createElement("div");
    row.className = "category-row";
    const label = document.createElement("span");
    label.textContent = categoryLabels[category.category] ?? category.category;
    const value = document.createElement("b");
    value.textContent = `${category.passed}/${category.total} · ${formatPercent(category.passRatePercent)}`;
    row.append(label, value);
    elements.categoryBreakdown.appendChild(row);
  }
}

function renderCases(results) {
  elements.caseCount.textContent = `${results.length} CASES`;
  elements.caseTable.replaceChildren();
  for (const result of results) {
    const row = document.createElement("tr");

    const categoryCell = document.createElement("td");
    const category = document.createElement("span");
    category.className = "case-category";
    category.textContent = categoryLabels[result.category] ?? result.category;
    categoryCell.appendChild(category);

    const queryCell = document.createElement("td");
    const query = document.createElement("b");
    query.className = "case-query";
    query.textContent = result.query;
    const detail = document.createElement("details");
    detail.className = "case-detail";
    const summary = document.createElement("summary");
    summary.textContent = "查看回答与检索证据";
    const answer = document.createElement("p");
    answer.textContent = result.answer;
    const evidence = document.createElement("dl");
    const retrievalTitle = document.createElement("dt");
    retrievalTitle.textContent = "Top 3 检索";
    const retrievalValue = document.createElement("dd");
    retrievalValue.textContent = result.retrieval.slice(0, 3).map((item) => `${item.sourceId} (${item.score})`).join(" · ") || "无";
    const citationTitle = document.createElement("dt");
    citationTitle.textContent = "答案引用";
    const citationValue = document.createElement("dd");
    citationValue.textContent = result.citations.map((item) => `[${item.index}] ${item.sourceId}`).join(" · ") || "无";
    evidence.append(retrievalTitle, retrievalValue, citationTitle, citationValue);
    detail.append(summary, answer, evidence);
    queryCell.append(query, detail);

    const expectedCell = document.createElement("td");
    expectedCell.textContent = statusText(result.expectedStatus, result.expectedReasonCode);
    const actualCell = document.createElement("td");
    actualCell.textContent = statusText(result.actualStatus, result.actualReasonCode);

    const sourceCell = document.createElement("td");
    const sourceTags = document.createElement("div");
    sourceTags.className = "source-tags";
    appendSourceTags(sourceTags, result.requiredSourceIds);
    sourceCell.appendChild(sourceTags);

    const outcomeCell = document.createElement("td");
    const outcome = document.createElement("span");
    outcome.className = `case-status ${result.outcome}`;
    outcome.textContent = result.outcome === "pass" ? "PASS" : "FAIL";
    outcomeCell.appendChild(outcome);

    row.append(categoryCell, queryCell, expectedCell, actualCell, sourceCell, outcomeCell);
    elements.caseTable.appendChild(row);
  }
}

function renderBadCases(summary) {
  elements.badCaseCount.textContent = `${summary.badCases.length} CASE${summary.badCases.length === 1 ? "" : "S"}`;
  elements.badCaseList.replaceChildren();
  if (!summary.badCases.length) {
    const clear = document.createElement("div");
    clear.className = "all-clear";
    const title = document.createElement("b");
    title.textContent = "冻结验收集当前没有 Bad Case";
    const copy = document.createTextNode("这只说明当前实现满足这 15 条预设规则；真实视频、开放问题和用户体验仍需另外验证。");
    clear.append(title, copy);
    elements.badCaseList.appendChild(clear);
    return;
  }
  for (const badCase of summary.badCases) {
    const card = document.createElement("article");
    card.className = "bad-case";
    const title = document.createElement("b");
    title.textContent = `${badCase.caseId} · ${badCase.query}`;
    const reasons = document.createElement("p");
    reasons.textContent = badCase.reasons.join("；");
    card.append(title, reasons);
    elements.badCaseList.appendChild(card);
  }
}

function runEvaluation() {
  const results = runRagEvaluation(RAG_EVALUATION_CASES);
  const summary = summarizeRagEvaluation(results);
  latestRun = Object.freeze({
    schemaVersion: RAG_EVALUATION_VERSION,
    generatedAt: new Date().toISOString(),
    datasetSize: RAG_EVALUATION_CASES.length,
    summary,
    results,
  });
  renderSummary(summary);
  renderCategories(summary);
  renderCases(results);
  renderBadCases(summary);
}

document.querySelector("#run-evaluation").addEventListener("click", runEvaluation);
document.querySelector("#export-evaluation").addEventListener("click", () => {
  if (!latestRun) runEvaluation();
  const blob = new Blob([JSON.stringify(latestRun, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `fitmind-rag-evaluation-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

runEvaluation();
