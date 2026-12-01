import { evaluateVideoCase, summarizeVideoEvaluation } from "./fitmind-video-evaluation.mjs";

const STORAGE_KEY = "fitmind.video-evaluation.v1";
const form = document.querySelector("#case-form");
const reportFile = document.querySelector("#report-file");
const reportState = document.querySelector("#report-state");
const expectedStatus = document.querySelector("#expected-status");
const readyFields = document.querySelector("#ready-fields");
const refusalField = document.querySelector("#refusal-field");
const formStatus = document.querySelector("#form-status");
const caseTable = document.querySelector("#case-table");
const summaryGrid = document.querySelector("#summary-grid");
const badCaseList = document.querySelector("#bad-case-list");
const caseCount = document.querySelector("#case-count");
let importedReport = null;
let records = readRecords();

function readRecords() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function parseMoments(value) {
  if (!value.trim()) return [];
  const seconds = value.split(/[，,]/u).map((item) => Number(item.trim()));
  if (seconds.some((item) => !Number.isFinite(item) || item < 0)) {
    throw new TypeError("关键时间点请使用逗号分隔的非负秒数");
  }
  return seconds.map((item) => Math.round(item * 1000));
}

function validateReport(report) {
  if (report?.schemaVersion !== "motion-report/v1") throw new TypeError("文件不是 MotionReport v1");
  if (!new Set(["ready", "insufficient-visibility", "insufficient-motion"]).has(report.status)) {
    throw new TypeError("报告状态无法识别");
  }
  if (!report.workoutId) throw new TypeError("报告缺少 workoutId");
  return report;
}

function updateStatusFields() {
  const refused = expectedStatus.value === "refuse";
  readyFields.classList.toggle("hidden", refused);
  refusalField.classList.toggle("hidden", !refused);
}

function metricCard(label, value, detail) {
  const article = document.createElement("article");
  article.className = "summary-card";
  const name = document.createElement("span");
  name.textContent = label;
  const metric = document.createElement("strong");
  metric.textContent = value;
  const note = document.createElement("small");
  note.textContent = detail;
  article.append(name, metric, note);
  return article;
}

function render() {
  const evaluated = records.map((record) => record.evaluation);
  const summary = summarizeVideoEvaluation(evaluated);
  summaryGrid.replaceChildren(
    metricCard("总体通过率", summary.passRatePercent === null ? "—" : `${summary.passRatePercent}%`, `${summary.passedCases}/${summary.totalCases} 项通过`),
    metricCard("平均次数误差", summary.meanRepAbsoluteError === null ? "—" : summary.meanRepAbsoluteError, "仅统计双方均评分的样本"),
    metricCard("次数误差≤1", summary.withinOneRepRatePercent === null ? "—" : `${summary.withinOneRepRatePercent}%`, "当前动作计数门槛"),
    metricCard("误拒 / 漏拒", `${summary.falseRefusals} / ${summary.missedRefusals}`, `${summary.correctRefusals} 项正确拒绝`),
    metricCard("时间点平均误差", summary.meanReviewMomentMaeMs === null ? "—" : `${(summary.meanReviewMomentMaeMs / 1000).toFixed(2)}s`, "仅统计数量一致的标注"),
  );

  caseCount.textContent = `${records.length} CASE${records.length === 1 ? "" : "S"}`;
  caseTable.replaceChildren();
  if (!records.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "empty";
    cell.textContent = "尚无评测样本。";
    row.appendChild(cell);
    caseTable.appendChild(row);
  } else {
    for (const record of records) {
      const result = record.evaluation;
      const row = document.createElement("tr");
      const cells = [
        record.videoLabel,
        record.groundTruth.expectedStatus === "ready" ? `应评分 · ${record.groundTruth.repCount}次` : "应拒绝",
        result.predictedStatus === "ready" ? `已评分 · ${record.report.metrics.repCount}次` : "已拒绝",
        result.repAbsoluteError === null ? "—" : String(result.repAbsoluteError),
        result.reviewMomentCountMatches === false
          ? "数量不一致"
          : Number.isFinite(result.reviewMomentMaeMs)
            ? `${(result.reviewMomentMaeMs / 1000).toFixed(2)}s`
            : "—",
        result.outcome === "pass" ? "通过" : "未通过",
      ];
      cells.forEach((value, index) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        if (index === 5) cell.className = result.outcome;
        row.appendChild(cell);
      });
      caseTable.appendChild(row);
    }
  }

  badCaseList.replaceChildren();
  if (!summary.badCases.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "尚无 Bad Case。";
    badCaseList.appendChild(empty);
  } else {
    for (const badCase of summary.badCases) {
      const item = document.createElement("article");
      item.className = "bad-case";
      const title = document.createElement("b");
      title.textContent = `${badCase.caseId} · ${badCase.videoLabel}`;
      const reason = document.createElement("p");
      reason.textContent = badCase.reasons.join("；");
      item.append(title, reason);
      badCaseList.appendChild(item);
    }
  }
}

reportFile.addEventListener("change", async () => {
  formStatus.textContent = "";
  try {
    const file = reportFile.files?.[0];
    if (!file) return;
    importedReport = validateReport(JSON.parse(await file.text()));
    reportState.textContent = `${importedReport.workoutId} · ${importedReport.status}`;
  } catch (error) {
    importedReport = null;
    reportState.textContent = "导入失败";
    formStatus.textContent = error.message;
  }
});

expectedStatus.addEventListener("change", updateStatusFields);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  formStatus.textContent = "";
  try {
    if (!importedReport) throw new TypeError("请先导入有效的 MotionReport JSON");
    const videoLabel = document.querySelector("#video-label").value.trim();
    const groundTruth = expectedStatus.value === "ready"
      ? {
          expectedStatus: "ready",
          repCount: Number(document.querySelector("#ground-truth-reps").value),
          reviewMomentsMs: parseMoments(document.querySelector("#ground-truth-moments").value),
        }
      : {
          expectedStatus: "refuse",
          refusalReason: document.querySelector("#refusal-reason").value.trim(),
        };
    const input = {
      caseId: `VIDEO-${String(records.length + 1).padStart(3, "0")}`,
      videoLabel,
      groundTruth,
      report: importedReport,
    };
    const evaluation = evaluateVideoCase(input);
    records = [{ ...input, evaluation, recordedAt: new Date().toISOString() }, ...records];
    saveRecords();
    form.reset();
    importedReport = null;
    reportState.textContent = "未导入报告";
    updateStatusFields();
    render();
  } catch (error) {
    formStatus.textContent = error.message;
  }
});

document.querySelector("#export-button").addEventListener("click", () => {
  const payload = {
    schemaVersion: "fitmind-video-evaluation/v1",
    exportedAt: new Date().toISOString(),
    thresholds: { maxRepAbsoluteError: 1, maxReviewMomentMaeMs: 1500 },
    summary: summarizeVideoEvaluation(records.map((record) => record.evaluation)),
    cases: records,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "fitmind-video-evaluation.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelector("#clear-button").addEventListener("click", () => {
  if (!records.length || !window.confirm("确定清空当前浏览器中的 FitMind 视频评测记录吗？")) return;
  records = [];
  saveRecords();
  render();
});

updateStatusFields();
render();
