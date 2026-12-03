import { initAgentChat, readAgentSession } from "./fitmind-chat-ui.mjs";
import { effectiveAgentMemory } from "./fitmind-agent.mjs";
import { saveReflection, nextSessionBriefing } from "./fitmind-reflection.mjs";
import { saveMemory, resolveRepCount } from "./fitmind-memory.mjs";
import { analyzeWorkout } from "./fitmind-motion.mjs";
import { analyzeLocalVideo } from "./fitmind-pose.mjs";
import { createMotionReport } from "./fitmind-report.mjs";
import { createReviewRecord } from "./fitmind-review.mjs";
import { compareWithPreviousWorkout, saveConfirmedWorkout, workoutTrend } from "./fitmind-history.mjs";
import { answerKnowledgeQuestion } from "./fitmind-rag.mjs";
import { answerWithEmbeddings, cancelEmbedding } from "./fitmind-embedding.mjs";
import {
  createPostWorkoutDecision,
  createSessionPolicy,
  evaluateReminderPolicy,
} from "./fitmind-session-agent.mjs";

const videoInput = document.querySelector("#video-input");
const uploadZone = document.querySelector("#upload-zone");
const videoWorkspace = document.querySelector("#video-workspace");
const video = document.querySelector("#workout-video");
const canvas = document.querySelector("#pose-canvas");
const context = canvas.getContext("2d");
const videoMeta = document.querySelector("#video-meta");
const analyzeButton = document.querySelector("#analyze-button");
const clearButton = document.querySelector("#clear-button");
const exportReportButton = document.querySelector("#export-report-button");
const analysisOverlay = document.querySelector("#analysis-overlay");
const analysisPercent = document.querySelector("#analysis-percent");
const traceList = document.querySelector("#trace-list");
const traceState = document.querySelector("#trace-state");
const resultPanel = document.querySelector("#result-panel");
const resultStatus = document.querySelector("#result-status");
const reviewTitle = document.querySelector("#review-title");
const reviewSummary = document.querySelector("#review-summary");
const reviewMoments = document.querySelector("#review-moments");
const agentDecisionPanel = document.querySelector("#agent-decision-panel");
const agentHeadline = document.querySelector("#agent-headline");
const agentNextAction = document.querySelector("#agent-next-action");
const reminderTimeline = document.querySelector("#reminder-timeline");
const memoryProposalCopy = document.querySelector("#memory-proposal-copy");
const memoryStatus = document.querySelector("#memory-status");
const confirmSessionButton = document.querySelector("#confirm-session-button");
const rejectSessionButton = document.querySelector("#reject-session-button");
const fewerCuesButton = document.querySelector("#fewer-cues-button");
const comparisonPanel = document.querySelector("#comparison-panel");
const comparisonTitle = document.querySelector("#comparison-title");
const comparisonReference = document.querySelector("#comparison-reference");
const comparisonGrid = document.querySelector("#comparison-grid");
const historyCount = document.querySelector("#history-count");
const historyList = document.querySelector("#history-list");
const ragForm = document.querySelector("#rag-form");
const ragQuery = document.querySelector("#rag-query");
const ragResultStatus = document.querySelector("#rag-result-status");
const ragEvidenceState = document.querySelector("#rag-evidence-state");
const ragAnswer = document.querySelector("#rag-answer");
const ragCitations = document.querySelector("#rag-citations");
const ragTrace = document.querySelector("#rag-trace");
const ragTraceList = document.querySelector("#rag-trace-list");

const HISTORY_KEY = "fitmind.confirmed-session-history.v1";
const MEMORY_KEY = "fitmind.confirmed-memory.v1";
const REFLECTION_KEY = "fitmind.confirmed-reflections.v1";

const skeletonConnections = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];
const highlightedLandmarks = new Set([11, 12, 23, 24, 25, 26, 27, 28]);
let videoUrl = null;
let analysisRunning = false;
let lastMotionReport = null;
let lastAnalysis = null;
let lastDecision = null;
let lastReminders = [];
let lastComparison = null;
let agentChat = null;
let correctionEvents = [];

function updateObservation(title, copy) {
  document.querySelector("#observation-title").textContent = title;
  document.querySelector("#observation-copy").textContent = copy;
}

function resetKnowledgeAnswer() {
  ragResultStatus.textContent = "WAITING";
  ragResultStatus.className = "risk-badge risk-muted";
  ragEvidenceState.textContent = "尚未检索";
  ragAnswer.textContent = "输入问题后，这里会展示答案、拒答原因和可点击的引用来源。";
  ragCitations.replaceChildren();
  ragTraceList.replaceChildren();
  ragTrace.classList.add("hidden");
  ragTrace.open = false;
}

function invalidateReview() {
  lastMotionReport = null;
  agentChat?.clearReview();
  lastAnalysis = null;
  lastDecision = null;
  lastReminders = [];
  lastComparison = null;
  exportReportButton.classList.add("hidden");
  resultPanel.classList.add("hidden");
  agentDecisionPanel.classList.add("hidden");
  comparisonPanel.classList.add("hidden");
  document.querySelector("#empty-review").classList.remove("hidden");
  document.querySelector("#review-feedback").reset();
  correctionEvents = [];
  document.querySelector("#correction-events").replaceChildren();
  document.querySelector("#feedback-status").textContent = "";
  document.querySelector("#question-answer").textContent = "分析完成后，可以在这里询问本次观察。";
  resetKnowledgeAnswer();
  clearCanvas();
}

function readLocalList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeLocalList(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function currentSessionPolicy() {
  return createSessionPolicy({
    recentReports: readLocalList(HISTORY_KEY),
    confirmedMemory: effectiveAgentMemory(readLocalList(MEMORY_KEY), readAgentSession()),
    confirmedReviews: readLocalList("fitmind.confirmed-reviews.v1"),
    confirmedReflections: readLocalList(REFLECTION_KEY),
  });
}

function renderSessionPolicy() {
  const policy = currentSessionPolicy();
  const temporary = readAgentSession().temporary;
  document.querySelector("#next-session-briefing").textContent = nextSessionBriefing({ reports: readLocalList(HISTORY_KEY), reflections: readLocalList(REFLECTION_KEY), memories: readLocalList(MEMORY_KEY), temporary });
  document.querySelector("#policy-target").textContent = `${policy.targetRepCount} 次`;
  document.querySelector("#policy-focus").textContent = policy.focus + (temporary["time-budget"] ? ` · 本次 ${temporary["time-budget"].value} 分钟` : "");
  document.querySelector("#policy-trigger").textContent = `连续 ${policy.consecutiveDeviations} 次下降`;
  document.querySelector("#policy-cooldown").textContent = `${Math.round(policy.cooldownMs / 1000)} 秒`;
  document.querySelector("#policy-rationale").textContent = policy.rationale + (policy.source === "confirmed-history" ? (policy.countSource === "user-confirmed" ? ` 次数采用用户确认值；原始预测为 ${policy.originalRepCount} 次。` : " 次数采用原始模型预测，尚无次数纠正。") : "");
  if (Object.keys(temporary).length) document.querySelector("#policy-rationale").textContent += " 本次临时要求优先，结束会话后恢复长期偏好。";
  document.querySelector("#policy-source").textContent = policy.source === "confirmed-history"
    ? "CONFIRMED HISTORY"
    : "DEFAULT POLICY";
  return policy;
}

function formatTime(milliseconds) {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function setWorkflow(step) {
  const order = ["policy", "upload", "pose", "review"];
  const activeIndex = order.indexOf(step);
  document.querySelectorAll(".workflow-step").forEach((element) => {
    const index = order.indexOf(element.dataset.step);
    element.classList.toggle("active", index === activeIndex);
    element.classList.toggle("done", index < activeIndex);
    if (index === activeIndex) element.setAttribute("aria-current", "step");
    else element.removeAttribute("aria-current");
  });
}

function resetTrace(message = "选择视频后，这里会显示模型加载、可见度、动作分段和拒绝评分原因。") {
  traceList.innerHTML = `<div class="trace-empty">${message}</div>`;
}

function addTrace(index, title, detail, state = "complete") {
  const item = document.createElement("div");
  item.className = `trace-item ${state}`;
  item.innerHTML = `<div class="trace-dot">${state === "alert" ? "!" : index}</div><div class="trace-copy"><b>${title}</b><span>${detail}</span></div>`;
  traceList.appendChild(item);
  return item;
}

function showError(message) {
  traceState.textContent = "需要处理";
  const note = document.createElement("div");
  note.className = "error-note";
  note.textContent = message;
  traceList.replaceChildren(note);
  updateObservation("暂时无法继续分析", message);
}

function clearCanvas() {
  context.clearRect(0, 0, canvas.width, canvas.height);
}

function drawPose(landmarks) {
  if (!video.videoWidth || !video.videoHeight) return;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  clearCanvas();
  if (!landmarks) return;
  context.lineWidth = Math.max(2, canvas.width / 360);
  context.strokeStyle = "rgba(200, 255, 104, .9)";
  context.fillStyle = "#c8ff68";
  for (const [startIndex, endIndex] of skeletonConnections) {
    const start = landmarks[startIndex];
    const end = landmarks[endIndex];
    if (!start || !end || (start.visibility ?? 0) < 0.45 || (end.visibility ?? 0) < 0.45) continue;
    context.beginPath();
    context.moveTo(start.x * canvas.width, start.y * canvas.height);
    context.lineTo(end.x * canvas.width, end.y * canvas.height);
    context.stroke();
  }
  for (const [index, landmark] of landmarks.entries()) {
    if (!highlightedLandmarks.has(index) || (landmark.visibility ?? 0) < 0.45) continue;
    context.beginPath();
    context.arc(landmark.x * canvas.width, landmark.y * canvas.height, Math.max(3, canvas.width / 180), 0, Math.PI * 2);
    context.fill();
  }
}

function clearVideo() {
  if (analysisRunning) return;
  invalidateReview();
  updateObservation("先从一段短视频开始", "选择一段侧面拍摄、全身入镜的侧卧屈膝抬腿视频。支持 3–60 秒的连续片段。");
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = null;
  video.removeAttribute("src");
  video.load();
  videoInput.value = "";
  videoWorkspace.classList.add("hidden");
  uploadZone.classList.remove("hidden");
  resultPanel.classList.add("hidden");
  agentDecisionPanel.classList.add("hidden");
  exportReportButton.classList.add("hidden");
  lastMotionReport = null;
  videoMeta.textContent = "尚未选择视频";
  traceState.textContent = "等待视频";
  resetTrace();
  setWorkflow("policy");
  clearCanvas();
}

function handleFile(file) {
  if (!file || analysisRunning) return;
  if (!file.type.startsWith("video/")) {
    showError("请选择 MP4、WebM 或浏览器可播放的 MOV 视频。");
    return;
  }
  if (file.size > 250 * 1024 * 1024) {
    showError("视频超过 250 MB。请先截取 15–60 秒的动作片段。");
    return;
  }
  invalidateReview();
  analyzeButton.disabled = true;
  updateObservation("正在读取你的片段", "视频准备好后，点击「开始观察」。");
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(file);
  uploadZone.classList.add("hidden");
  videoWorkspace.classList.remove("hidden");
  resultPanel.classList.add("hidden");
  agentDecisionPanel.classList.add("hidden");
  setWorkflow("upload");
  traceState.textContent = "读取视频";
  resetTrace("正在读取视频时长与分辨率……");

  video.onloadedmetadata = () => {
    const duration = video.duration;
    videoMeta.textContent = `${file.name} · ${duration.toFixed(1)} 秒 · ${(file.size / 1024 / 1024).toFixed(1)} MB`;
    if (duration > 60.5) {
      analyzeButton.disabled = true;
      showError("当前原型只分析 60 秒以内的视频。请截取一个连续动作片段后重试。");
      return;
    }
    if (duration < 3) {
      analyzeButton.disabled = true;
      showError("视频太短，至少需要约 3 秒才能识别一个完整动作循环。");
      return;
    }
    analyzeButton.disabled = false;
    traceState.textContent = "可以分析";
    traceList.innerHTML = "";
    addTrace("01", "本地视频已就绪", `${duration.toFixed(1)} 秒；原始帧不会上传。`);
    updateObservation("片段已经准备好了", "点击「开始观察」，分析动作次数、相对幅度变化和可回看的时间点。");
  };

  video.onerror = () => {
    analyzeButton.disabled = true;
    showError("浏览器无法解码这个视频。请尝试导出为 H.264 MP4 或 WebM。 ");
  };
  video.src = videoUrl;
  video.load();
}

function renderAgentDecision(decision, reminderResult) {
  agentHeadline.textContent = decision.headline;
  agentNextAction.textContent = decision.nextAction;
  reminderTimeline.innerHTML = "";
  if (decision.status !== "ready") {
    memoryProposalCopy.textContent = "拒绝评分时不会生成或保存训练记忆。";
    confirmSessionButton.disabled = true;
    fewerCuesButton.disabled = true;
  } else {
    confirmSessionButton.disabled = false;
    fewerCuesButton.disabled = false;
    if (reminderResult.reminders.length) {
      for (const reminder of reminderResult.reminders) {
        const item = document.createElement("div");
        item.className = "reminder-event";
        item.innerHTML = `<b>第 ${reminder.repNumber} 次 · ${formatTime(reminder.timestampMs)}</b><span>连续偏差后触发：${reminder.cueText}</span><button type="button" data-speak="${reminder.cueText}">试听</button>`;
        const dismiss = document.createElement("button"); dismiss.type = "button"; dismiss.textContent = "这条不用提醒";
        dismiss.addEventListener("click", () => { dismiss.disabled = true; dismiss.textContent = "已反馈"; agentChat?.behavior("dismiss-reminder"); });
        item.append(dismiss);
        reminderTimeline.appendChild(item);
      }
    } else {
      reminderTimeline.innerHTML = '<div class="trace-empty">没有连续达到提醒条件；单次波动不会打断训练。</div>';
    }
    memoryProposalCopy.textContent = "可保存这次训练报告供下次比较。下方 Agent 会邀请你补充感受；长期偏好单独确认，不随报告保存。";
  }
  memoryStatus.textContent = "";
  agentDecisionPanel.classList.remove("hidden");
}

function describeReport(report) {
  if (report.status === "insufficient-visibility") {
    return {
      title: "这段视频暂时无法评分",
      summary: `只有 ${Math.round(report.visibilityCoverage * 100)}% 的采样帧能稳定看到髋、膝和脚踝。请调整机位，确保整条活动腿持续入镜。`,
      badge: "LOW VISIBILITY",
      badgeClass: "risk-muted",
    };
  }
  if (report.status === "insufficient-motion") {
    return {
      title: "没有识别到完整动作循环",
      summary: "系统看到了身体关键点，但没有稳定识别出“屈膝前收 → 伸膝抬腿 → 屈膝回收”。请上传只包含这一动作的连续片段。",
      badge: "NO COMPLETE REP",
      badgeClass: "risk-muted",
    };
  }
  const retention = report.amplitudeRetentionPercent;
  const amplitudeText = retention < 75
    ? "后段抬腿幅度相比前段个人基线明显下降。"
    : retention < 90
      ? "后段抬腿幅度出现了一定下降。"
      : "后段抬腿幅度整体保持稳定。";
  const stabilityText = report.maxTorsoDriftDegrees >= 8
    ? "同时观察到躯干方向变化，建议回看对应时间点。"
    : "躯干方向相对前段基线较稳定。";
  return {
    title: `识别到 ${report.repCount} 次抬起—回落循环`,
    summary: `${amplitudeText}${stabilityText}计数来自画面中的抬起与回落，不代表每次屈膝到位或动作合格；也不代表医学或肌肉发力判断。`,
    badge: "LOCAL RESULT",
    badgeClass: "risk-low",
  };
}

function renderReport(report) {
  const description = describeReport(report);
  resultStatus.textContent = description.badge;
  resultStatus.className = `risk-badge ${description.badgeClass}`;
  reviewTitle.textContent = description.title;
  reviewSummary.textContent = description.summary;
  document.querySelector("#rep-count").textContent = String(report.repCount);
  document.querySelector("#amplitude-retention").textContent = report.amplitudeRetentionPercent === null ? "—" : `${report.amplitudeRetentionPercent}%`;
  document.querySelector("#knee-extension").textContent = report.medianPeakKneeAngle === null ? "—" : `${report.medianPeakKneeAngle}°`;
  document.querySelector("#torso-drift").textContent = report.maxTorsoDriftDegrees === null ? "—" : `${report.maxTorsoDriftDegrees}°`;
  reviewMoments.innerHTML = "";

  for (const moment of report.reviewMoments) {
    const item = document.createElement("div");
    item.className = "review-moment";
    const copy = moment.kind === "amplitude-drop"
      ? `第 ${moment.repNumber} 次：最高点约为前段基线的 ${moment.retentionPercent}%`
      : `第 ${moment.repNumber} 次：躯干方向相对前段变化约 ${moment.driftDegrees}°`;
    item.innerHTML = `<span>${copy}</span><button type="button" data-seek-ms="${moment.timestampMs}">${formatTime(moment.timestampMs)} 回看</button>`;
    reviewMoments.appendChild(item);
  }
  if (!report.reviewMoments.length) {
    reviewMoments.innerHTML = '<div class="trace-empty">这段视频没有产生需要单独回看的时间点。</div>';
  }
  resultPanel.classList.remove("hidden");
  resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

const comparisonMetricPresentation = Object.freeze({
  repCount: { label: "完整动作", unit: " 次" },
  amplitudeRetentionPercent: { label: "幅度保留", unit: "%" },
  medianPeakKneeAngle: { label: "最高点膝角", unit: "°" },
  maxTorsoDriftDegrees: { label: "躯干漂移", unit: "°" },
});

function formatLocalDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "时间未知"
    : new Intl.DateTimeFormat("zh-CN", {
        month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      }).format(date);
}

function renderComparison(report) {
  lastComparison = compareWithPreviousWorkout(report, readLocalList(HISTORY_KEY), readLocalList("fitmind.confirmed-reviews.v1"));
  comparisonGrid.replaceChildren();
  comparisonPanel.classList.remove("hidden");

  if (lastComparison.status !== "comparable") {
    comparisonTitle.textContent = lastComparison.reason;
    comparisonReference.textContent = lastComparison.status === "no-baseline"
      ? "确认本次后，将作为下一次基线"
      : "本次不会写入训练历史";
    return;
  }

  comparisonTitle.textContent = "本次相对上一次的可见变化";
  comparisonReference.textContent = `上一次 · ${formatLocalDate(lastComparison.previousCapturedAt)} ${lastComparison.versionNote}`;
  for (const [metric, change] of Object.entries(lastComparison.changes)) {
    const presentation = comparisonMetricPresentation[metric];
    const card = document.createElement("article");
    card.className = `comparison-card ${change.direction}`;
    const label = document.createElement("span");
    label.textContent = presentation.label;
    const value = document.createElement("strong");
    const prefix = change.delta > 0 ? "+" : "";
    value.textContent = `${prefix}${change.delta}${presentation.unit}`;
    const detail = document.createElement("small");
    detail.textContent = `${change.previous}${presentation.unit.trim()} → ${change.current}${presentation.unit.trim()}`;
    if (metric === "repCount") {
      detail.textContent += `；上次：${change.previousSource === "user-confirmed" ? "用户确认" : "模型预测"}（原始 ${change.previousOriginal}），本次：${change.currentSource === "user-confirmed" ? "用户确认" : "模型预测"}（原始 ${change.currentOriginal}）`;
    } else { detail.textContent += "；均为模型指标，次数纠正不确认这些指标。"; }
    card.append(label, value, detail);
    comparisonGrid.appendChild(card);
  }
}

function renderHistory() {
  const reports = readLocalList(HISTORY_KEY)
    .filter((report) => report?.schemaVersion === "motion-report/v1" && report.status === "ready")
    .sort((left, right) => Date.parse(right.capturedAt) - Date.parse(left.capturedAt));
  historyCount.textContent = `${reports.length} REPORT${reports.length === 1 ? "" : "S"}`;
  const moduleCount = document.querySelector("#history-module-count");
  if (moduleCount) moduleCount.textContent = reports.length ? `${reports.length} 条记录` : "暂无记录";
  historyList.replaceChildren();
  if (!reports.length) {
    const empty = document.createElement("div");
    empty.className = "trace-empty";
    empty.textContent = "确认一次可评分的训练后，完整 MotionReport 会保存在当前浏览器。原始视频不会保存。";
    historyList.appendChild(empty);
    return;
  }
  const trend = workoutTrend(reports, readLocalList("fitmind.confirmed-reviews.v1"));
  const trendBox = document.createElement("div"); trendBox.className = "trace-empty";
  if (trend.length < 2) trendBox.textContent = "至少保存两次同动作、同算法版本的报告后，显示趋势。";
  else {
    const first = trend[0], last = trend.at(-1);
    trendBox.textContent = `同动作、同算法版本的 ${trend.length} 次记录：次数 ${first.count.value} → ${last.count.value}；幅度保留 ${first.retention}% → ${last.retention}%；躯干漂移 ${first.drift}° → ${last.drift}°。次数增加不代表动作质量改善；拍摄角度也会影响模型指标。`;
    const table = document.createElement("table"); table.className = "history-trend";
    const caption = table.createCaption(); caption.textContent = "从早到晚的训练趋势（次数采用最新纠正，其余为模型估计）";
    const head = table.createTHead().insertRow();
    for (const label of ["训练时间", "次数", "幅度保留", "躯干漂移"]) {const th = document.createElement("th"); th.scope = "col"; th.textContent = label; head.append(th);}
    const body = table.createTBody();
    for (const point of trend) {const row = body.insertRow(); for (const value of [formatLocalDate(point.capturedAt), `${point.count.value} (${point.count.source === "user-confirmed" ? "已纠正" : "预测"})`, `${point.retention}%`, `${point.drift}°`]) row.insertCell().textContent = value;}
    trendBox.append(table);
  }
  historyList.append(trendBox);
  for (const report of reports) {
    const row = document.createElement("article");
    row.className = "history-row";
    const date = document.createElement("time");
    date.dateTime = report.capturedAt;
    date.textContent = formatLocalDate(report.capturedAt);
    const summary = document.createElement("span");
    const count = resolveRepCount(report, readLocalList("fitmind.confirmed-reviews.v1"));
    summary.textContent = `${count.value} 次（${count.source === "user-confirmed" ? "用户确认" : "模型预测"}，原始 ${count.original}） · 幅度保留 ${report.metrics.amplitudeRetentionPercent}% · 躯干漂移 ${report.metrics.maxTorsoDriftDegrees}°`;
    const badge = document.createElement("b");
    badge.textContent = "已确认";
    const details = document.createElement("details");
    const toggle = document.createElement("summary"); toggle.textContent = "查看依据与纠正次数";
    const evidence = document.createElement("p");
    evidence.textContent = `动作：${report.exerciseId}；算法：${report.provenance?.algorithmVersion || "未记录"}；报告：${report.workoutId}。原始视频不保存在历史中。`;
    const form = document.createElement("form"); form.className = "history-correction";
    const label = document.createElement("label"); label.textContent = "实际完成次数 ";
    const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.max = "999"; input.step = "1"; input.required = true; input.value = count.value; label.append(input);
    const save = document.createElement("button"); save.type = "submit"; save.className = "ghost-button"; save.textContent = "保存纠正";
    const message = document.createElement("p"); message.setAttribute("role", "status");
    form.append(label, save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const key = "fitmind.confirmed-reviews.v1";
      try {
        const existing = readLocalList(key);
        const prior = existing.find(r => r.report?.workoutId === report.workoutId);
        const record = createReviewRecord({report, actualCount:input.value});
        if (prior) {record.feedback = prior.feedback; record.correction.events = prior.correction?.events || []; record.correction.durationSeconds = prior.correction?.durationSeconds;}
        if (!writeLocalList(key, [record, ...existing.filter(r => r.report?.workoutId !== report.workoutId)].slice(0,20))) {message.textContent = "未能保存，请检查浏览器存储设置。"; return;}
        renderHistory(); renderSessionPolicy(); renderSavedReviews();
        if (lastMotionReport) renderComparison(lastMotionReport);
      } catch(error) { message.textContent = error.message; }
    });
    details.append(toggle, evidence, form, message);
    row.append(date, summary, badge, details);
    historyList.appendChild(row);
  }
}

function renderKnowledgeResult(result) {
  const answered = result.status === "answered";
  ragResultStatus.textContent = answered ? "GROUNDED" : "REFUSED";
  ragResultStatus.className = `risk-badge ${answered ? "risk-low" : "risk-muted"}`;
  ragEvidenceState.textContent = result.answer.includes("本次结构化报告")
    ? "已结合本次 MotionReport"
    : answered
      ? "仅使用知识库依据"
      : `拒答原因：${result.reasonCode}`;
  ragAnswer.textContent = result.answer;
  ragCitations.replaceChildren();

  for (const citation of result.citations) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = citation.url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = `[${citation.index}] ${citation.title}`;
    const meta = document.createElement("span");
    meta.textContent = `${citation.publisher} · 核对于 ${citation.reviewedAt}`;
    item.append(link, meta);
    ragCitations.appendChild(item);
  }

  ragTraceList.replaceChildren();
  for (const match of result.retrieval) {
    const row = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = match.title;
    const detail = document.createElement("span");
    detail.textContent = `得分 ${match.score.toFixed(3)}${Number.isFinite(match.semanticScore) ? ` · 语义相似度 ${match.semanticScore.toFixed(3)}` : ""} · 命中：${match.matchedTerms.join("、") || "语义或安全边界"}`;
    row.append(title, detail);
    ragTraceList.appendChild(row);
  }
  ragTrace.classList.toggle("hidden", result.retrieval.length === 0);
}

let ragRequestId = 0;
document.querySelector("#embedding-cancel").addEventListener("click", cancelEmbedding);
async function askKnowledge(query) {
  const requestId = ++ragRequestId;
  const report = lastMotionReport;
  const result = await answerWithEmbeddings({ query, motionReport: report, onProgress: text => {
    if (requestId === ragRequestId) { document.querySelector("#embedding-status").textContent = text; document.querySelector("#embedding-cancel").hidden = false; }
  } });
  if (requestId !== ragRequestId) return;
  document.querySelector("#embedding-cancel").hidden = true;
  if (report?.workoutId !== lastMotionReport?.workoutId) { document.querySelector("#embedding-status").textContent = "报告已变化，请重新提问。"; return; }
  document.querySelector("#embedding-status").textContent = result.fallbackReason || (result.retrievalMode === "hybrid-local-embedding" ? "已使用本地 Embedding＋词项混合检索。相似度不是正确率。" : "已先检查安全与报告证据边界，本次无需运行语义模型。");
  renderKnowledgeResult(result);
  document.querySelector("#rag-result").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function runAnalysis() {
  if (analysisRunning || analyzeButton.disabled) return;
  invalidateReview();
  analysisPercent.textContent = "0%";
  updateObservation("正在观察动作", "我们会先检查画面是否看得清，再识别完整动作。首次使用需要加载模型，请稍候。");
  analysisRunning = true;
  analyzeButton.disabled = true;
  clearButton.disabled = true;
  analysisOverlay.classList.remove("hidden");
  resultPanel.classList.add("hidden");
  traceList.innerHTML = "";
  traceState.textContent = "加载模型";
  setWorkflow("pose");
  addTrace("01", "视频留在本机", "对象 URL 只在当前页面内可见，不执行上传。 ");
  const progressTrace = addTrace("02", "加载并运行姿态模型", "首次使用需要联网下载约 6 MB 的模型文件。");
  const progress = document.createElement("div");
  progress.className = "trace-progress";
  progress.innerHTML = "<i></i>";
  progressTrace.querySelector(".trace-copy").appendChild(progress);
  const progressBar = progress.querySelector("i");

  try {
    const samples = await analyzeLocalVideo(video, {
      onProgress(value) {
        const percent = Math.round(value * 100);
        analysisPercent.textContent = `${percent}%`;
        progressBar.style.width = `${percent}%`;
        traceState.textContent = `本地分析 ${percent}%`;
      },
      onLandmarks(landmarks) {
        drawPose(landmarks);
      },
    });
    addTrace("03", "关键点采样完成", `获得 ${samples.length} 个采样帧（含未检出帧）；开始识别动作循环。`);
    const report = analyzeWorkout(samples);
    const policy = currentSessionPolicy();
    const reminderResult = evaluateReminderPolicy({
      reps: report.reps,
      baselineRepCount: report.baselineRepCount,
      policy,
    });
    const decision = createPostWorkoutDecision({ analysis: report, reminders: reminderResult.reminders });
    lastAnalysis = report;
    lastDecision = decision;
    lastReminders = reminderResult.reminders;
    lastMotionReport = createMotionReport({
      workoutId: globalThis.crypto?.randomUUID?.() ?? `workout-${Date.now()}`,
      userId: "local-user",
      capturedAt: new Date().toISOString(),
      analysis: report,
    });
    addTrace(
      "04",
      report.status === "ready" ? "动作分段完成" : "触发拒绝评分",
      report.status === "ready"
        ? `识别 ${report.repCount} 次完整循环；可见度覆盖 ${Math.round(report.visibilityCoverage * 100)}%。`
        : report.status === "insufficient-visibility"
          ? `关键点可见度仅 ${Math.round(report.visibilityCoverage * 100)}%，不输出幅度评分。`
          : "未识别到完整的屈膝、抬腿与回收循环。",
      report.status === "ready" ? "complete" : "alert",
    );
    setWorkflow("review");
    traceState.textContent = "复盘完成";
    exportReportButton.classList.remove("hidden");
    renderReport(report);
    renderComparison(lastMotionReport);
    renderAgentDecision(decision, reminderResult);
    agentChat?.beginReview(lastMotionReport);
    const description = describeReport(report);
    updateObservation(description.title, description.summary);
    document.querySelector("#empty-review").classList.add("hidden");
  } catch (error) {
    console.error(error);
    showError(error?.message || "分析失败。请检查网络、视频格式后重试。");
    setWorkflow("pose");
  } finally {
    analysisRunning = false;
    analyzeButton.disabled = false;
    clearButton.disabled = false;
    analysisOverlay.classList.add("hidden");
  }
}

videoInput.addEventListener("change", () => handleFile(videoInput.files?.[0]));
analyzeButton.addEventListener("click", runAnalysis);
clearButton.addEventListener("click", clearVideo);
exportReportButton.addEventListener("click", () => {
  if (!lastMotionReport) return;
  const blob = new Blob([JSON.stringify(lastMotionReport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${lastMotionReport.workoutId}.motion-report.json`;
  link.click();
  URL.revokeObjectURL(url);
});
reviewMoments.addEventListener("click", (event) => {
  const button = event.target.closest("[data-seek-ms]");
  if (!button) return;
  video.currentTime = Number(button.dataset.seekMs) / 1000;
  video.scrollIntoView({ behavior: "smooth", block: "center" });
});

reminderTimeline.addEventListener("click", (event) => {
  const button = event.target.closest("[data-speak]");
  if (!button || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(button.dataset.speak));
});

confirmSessionButton.addEventListener("click", () => {
  if (!lastMotionReport || !lastAnalysis || lastDecision?.status !== "ready") return;
  const history = readLocalList(HISTORY_KEY);
  const saved = writeLocalList(HISTORY_KEY, saveConfirmedWorkout(history, lastMotionReport));
  memoryStatus.textContent = saved ? "已保存完整动作报告；训练历史和下一次策略已更新。" : "浏览器阻止了本地保存，本次结果仍只在当前页面可见。";
  renderSessionPolicy();
  renderHistory();
  renderComparison(lastMotionReport);
});

rejectSessionButton.addEventListener("click", () => {
  memoryStatus.textContent = "未保存。本次结果不会影响下一次策略。";
});

fewerCuesButton.addEventListener("click", () => {
  const memory = readLocalList(MEMORY_KEY);
  const saved = writeLocalList(MEMORY_KEY, saveMemory(memory, {
    category: "reminder-preference", value: "更少提醒", source: "user", reason: "用户点击少提醒按钮",
  }));
  renderMemoryManager();
  memoryStatus.textContent = saved ? "已确认偏好：下次连续4次下降才提醒，冷却25秒。" : "浏览器阻止了本地保存。";
  renderSessionPolicy();
});

for (const eventName of ["dragenter", "dragover"]) {
  uploadZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    uploadZone.classList.add("dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  uploadZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    uploadZone.classList.remove("dragging");
  });
}
uploadZone.addEventListener("drop", (event) => handleFile(event.dataTransfer?.files?.[0]));
window.addEventListener("beforeunload", () => {
  if (videoUrl) URL.revokeObjectURL(videoUrl);
});

renderSessionPolicy();
renderHistory();
setWorkflow("policy");

function revealFeatureModule(targetId) {
  const target = document.getElementById(targetId);
  const module = target?.closest(".feature-module");
  if (module) module.open = true;
}

document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="#"]');
  const targetId = link?.getAttribute("href")?.slice(1);
  if (targetId) revealFeatureModule(targetId);
});

if (location.hash) revealFeatureModule(location.hash.slice(1));
window.addEventListener("hashchange", () => revealFeatureModule(location.hash.slice(1)));

uploadZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    videoInput.click();
  }
});

document.querySelector(".question-list").addEventListener("click", (event) => {
  const question = event.target.closest("[data-question]")?.dataset.question;
  if (!question) return;
  let answer;
  if (question === "privacy") {
    answer = "不会上传或保存原始视频。你确认后，动作摘要和偏好才会保存在当前浏览器；复盘反馈需单独确认。首次加载分析模型需要联网。";
  } else if (!lastAnalysis) {
    answer = "还没有本次分析证据。请先选择视频并完成分析，我不会根据空白画面推测你的动作。";
  } else if (question === "evidence" || lastAnalysis.status !== "ready") {
    answer = describeReport(lastAnalysis).summary;
  } else {
    answer = lastReminders.length
      ? lastReminders.map((item) => `${formatTime(item.timestampMs)} · 第 ${item.repNumber} 次：${item.cueText}`).join("\n") + "\n这些提醒来自本次连续动作变化与提醒间隔规则，不是肌肉发力判断。"
      : "本次没有连续达到提醒条件，因此没有触发提醒。单次波动不会直接触发提醒。";
  }
  document.querySelector("#question-answer").textContent = answer;
});

ragForm.addEventListener("submit", (event) => {
  event.preventDefault();
  askKnowledge(ragQuery.value);
});

document.querySelector(".rag-suggestions").addEventListener("click", (event) => {
  const query = event.target.closest("[data-rag-question]")?.dataset.ragQuestion;
  if (!query) return;
  ragQuery.value = query;
  askKnowledge(query);
});

function reviewRecord() {
  return createReviewRecord({
    report: lastMotionReport,
    actualCount: document.querySelector("#feedback-actual-count").value,
    events: correctionEvents,
    durationSeconds: video.duration,
    accuracy: document.querySelector("#feedback-accuracy").value,
    note: document.querySelector("#feedback-note").value.trim(),
  });
}

function renderCorrections() {
  const list = document.querySelector("#correction-events");
  list.replaceChildren();
  correctionEvents.forEach((event, index) => {
    const item = document.createElement("li");
    const seek = document.createElement("button");
    seek.type = "button";
    seek.textContent = `${(event.timestampMs / 1000).toFixed(2)} 秒 · ${event.kind === "missed" ? "漏计" : "多计"}`;
    seek.addEventListener("click", () => { video.currentTime = event.timestampMs / 1000; });
    const remove = document.createElement("button");
    remove.type = "button"; remove.textContent = "撤销";
    remove.addEventListener("click", () => { correctionEvents.splice(index, 1); renderCorrections(); });
    item.append(seek, remove); list.append(item);
  });
}

for (const [id, kind] of [["mark-missed", "missed"], ["mark-extra", "extra"]]) {
  document.getElementById(id).addEventListener("click", () => {
    const status = document.querySelector("#feedback-status");
    if (!lastMotionReport || analysisRunning) { status.textContent = "请先完成一次分析。"; return; }
    const entered = document.querySelector("#feedback-time").value;
    const seconds = entered === "" ? video.currentTime : Number(entered);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > video.duration) {
      status.textContent = "请填写视频范围内的秒数。"; return;
    }
    const timestampMs = Math.round(seconds * 1000);
    if (correctionEvents.some(event => event.kind === kind && event.timestampMs === timestampMs)) {
      status.textContent = "这个时间点已经标记过了。"; return;
    }
    correctionEvents.push({ kind, timestampMs });
    renderCorrections(); status.textContent = "已加入待保存纠正；可撤销，确认后再保存。";
  });
}

function renderSavedReviews() {
  const container = document.querySelector("#saved-reviews");
  container.replaceChildren();
  const records = readLocalList("fitmind.confirmed-reviews.v1");
  container.classList.toggle("hidden", records.length === 0);
  if (!records.length) return;
  const title = document.createElement("h3"); title.textContent = "已保存的复盘纠正"; container.append(title);
  for (const record of records) {
    const line = document.createElement("p");
    line.textContent = `${record.recordedAt ?? ""} · 系统 ${record.report?.metrics?.repCount ?? "—"} 次 · 实际 ${record.correction?.actualRepCount ?? "未填写"} 次 · 纠正标记 ${record.correction?.events?.length ?? 0} 条 `;
    const download = document.createElement("button"); download.type = "button"; download.textContent = "下载此记录";
    download.addEventListener("click", () => downloadReviewRecord(record));
    line.append(download); container.append(line);
  }
}

function downloadReviewRecord(record) {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = `${record.report.workoutId}.review.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelector("#review-feedback").addEventListener("submit", (event) => {
  event.preventDefault();
  const status = document.querySelector("#feedback-status");
  if (!lastMotionReport) {status.textContent = "请先完成一次分析。"; return;}
  if (!document.querySelector("#feedback-consent").checked) {
    status.textContent = "请先确认是否将本次复盘保存到浏览器。"; return;
  }
  let record;
  try { record = reviewRecord(); } catch (error) { status.textContent = error.message; return; }
  const key = "fitmind.confirmed-reviews.v1";
  const previous = readLocalList(key).filter((item) => item.report?.workoutId !== record.report.workoutId);
  const saved = writeLocalList(key, [record, ...previous].slice(0, 20));
  renderSavedReviews();
  renderSessionPolicy(); renderHistory();
  if (lastMotionReport) renderComparison(lastMotionReport);
  status.textContent = saved ? "本次复盘已保存到当前浏览器；你的纠正与原始观察分开保留。" : "浏览器阻止了保存，可以下载复盘记录。";
});

document.querySelector("#download-review").addEventListener("click", () => {
  if (!lastMotionReport) return;
  try { downloadReviewRecord(reviewRecord()); }
  catch (error) { document.querySelector("#feedback-status").textContent = error.message; return; }
  document.querySelector("#feedback-status").textContent = "已下载当前复盘记录；下载不会自动保存到浏览器记忆。";
});

renderSavedReviews();

function renderMemoryManager() {
  const list = document.querySelector("#memory-list"); list.replaceChildren();
  const memories = readLocalList(MEMORY_KEY);
  if (!memories.length) { list.textContent = "尚无已确认偏好或训练重点。"; return; }
  for (const memory of memories) {
    const row = document.createElement("article"); row.className = "memory-entry";
    const text = document.createElement("p");
    text.textContent = `${memory.category === "reminder-preference" ? "提醒偏好" : "训练重点"}：${memory.value}`;
    const provenance = document.createElement("small");
    provenance.textContent = `来源：${memory.source === "agent-proposal-confirmed" ? "系统提出，用户确认" : memory.source === "explicit-user-directive" ? "对话中的明确长期指令" : memory.source === "agent-inference-confirmed" ? "Agent提取，用户确认" : memory.source === "user" ? "用户设置" : "旧版已确认记忆（来源未记录）"}；更新：${memory.updatedAt ? formatLocalDate(memory.updatedAt) : "未记录"}。${memory.reason || ""}`;
    const edit = document.createElement("button"); edit.type = "button"; edit.textContent = "修改";
    edit.textContent = "告诉 Agent 更正";
    edit.addEventListener("click", () => agentChat?.focus(memory.category === "reminder-preference" ? "以后请恢复默认提醒" : "以后训练重点改为"));
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "删除";
    remove.addEventListener("click", () => {
      const saved = writeLocalList(MEMORY_KEY, readLocalList(MEMORY_KEY).filter(item => item.category !== memory.category));
      document.querySelector("#memory-manager-status").textContent = saved ? "记忆已删除，下次策略已更新；训练报告不受影响。" : "浏览器阻止了删除，请重试。";
      if (saved) agentChat?.forget(memory.category);
      renderMemoryManager(); renderSessionPolicy();
    });
    row.append(text, provenance, edit, remove); list.append(row);
  }
}
renderMemoryManager();
agentChat = initAgentChat({
  getMemory: () => readLocalList(MEMORY_KEY),
  setMemory: memories => writeLocalList(MEMORY_KEY, memories),
  getReport: () => lastMotionReport,
  getHistory: () => readLocalList(HISTORY_KEY),
  getReviews: () => readLocalList("fitmind.confirmed-reviews.v1"),
  onChange: () => { renderMemoryManager(); renderSessionPolicy(); renderReflectionHistory(); },
  onSeek: timestampMs => { video.currentTime = timestampMs / 1000; video.scrollIntoView({ behavior: "smooth", block: "center" }); },
  onSaveReflection: (reflection, report) => {
    const records = saveReflection(readLocalList(REFLECTION_KEY), reflection, report);
    if (!writeLocalList(HISTORY_KEY, saveConfirmedWorkout(readLocalList(HISTORY_KEY), report))) throw new Error("训练报告未能保存，请检查浏览器存储后重试。");
    if (!writeLocalList(REFLECTION_KEY, records)) { renderHistory(); renderSessionPolicy(); throw new Error("报告已保存，但反馈未能保存，请重试。"); }
    renderHistory(); renderComparison(report);
  },
});

function renderReflectionHistory() {
  const list = document.querySelector("#reflection-history"); list.replaceChildren();
  for (const record of readLocalList(REFLECTION_KEY)) {
    const row = document.createElement("p");
    row.textContent = `${formatLocalDate(record.savedAt)} · ${record.feedback.text}（这次训练的用户自述） `;
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "删除这次反馈";
    remove.addEventListener("click", () => {
      if (writeLocalList(REFLECTION_KEY, readLocalList(REFLECTION_KEY).filter(item => item.workoutId !== record.workoutId))) { agentChat?.clearReview(); renderReflectionHistory(); renderSessionPolicy(); }
      else document.querySelector("#memory-manager-status").textContent = "删除失败，请检查浏览器存储。";
    });
    row.append(remove); list.append(row);
  }
  if (!list.childElementCount) list.textContent = "暂无已保存的对话复盘。分析视频后，在对话中反馈并确认保存。";
}
renderReflectionHistory();
