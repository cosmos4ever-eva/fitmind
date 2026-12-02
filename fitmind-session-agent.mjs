import { resolveRepCount } from "./fitmind-memory.mjs";
import { reflectionForReport } from "./fitmind-reflection.mjs";
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const DEFAULT_POLICY = Object.freeze({
  targetRepCount: 20,
  amplitudeThresholdPercent: 85,
  consecutiveDeviations: 3,
  cooldownMs: 20_000,
  cueText: "慢一点，回到刚才的高度。",
});

export function createSessionPolicy({ recentReports = [], confirmedMemory = [], confirmedReviews = [], confirmedReflections = [] } = {}) {
  const latestReadyReport = recentReports.find((report) => report?.status === "ready");
  const prefersFewerCues = confirmedMemory.some(
    (memory) => memory.category === "reminder-preference" && /更少|少提醒|少打断/u.test(memory.value),
  );
  const countEvidence = resolveRepCount(latestReadyReport, confirmedReviews);
  const previousRepCount = countEvidence.value;
  const rememberedFocus = confirmedMemory.find(memory => memory.category === "training-focus")?.value;
  const previousRetention = latestReadyReport?.metrics?.amplitudeRetentionPercent;
  const feedback = reflectionForReport(confirmedReflections, latestReadyReport)?.feedback;
  const disputed = ["observation-disputed", "intentional-amplitude"].includes(feedback?.kind);
  const needsStabilityFocus = !disputed && Number.isFinite(previousRetention)
    && previousRetention < DEFAULT_POLICY.amplitudeThresholdPercent;

  return Object.freeze({
    ...DEFAULT_POLICY,
    targetRepCount: needsStabilityFocus && Number.isFinite(previousRepCount)
      ? Math.min(previousRepCount, Math.max(4, previousRepCount - 2))
      : Number.isFinite(previousRepCount)
        ? previousRepCount
        : DEFAULT_POLICY.targetRepCount,
    consecutiveDeviations: prefersFewerCues ? 4 : DEFAULT_POLICY.consecutiveDeviations,
    cooldownMs: prefersFewerCues ? 25_000 : DEFAULT_POLICY.cooldownMs,
    focus: rememberedFocus || (needsStabilityFocus ? "保持后半段动作幅度" : "建立稳定的个人基线"),
    countSource: countEvidence.source,
    originalRepCount: countEvidence.original,
    rationale: disputed ? "上次的幅度变化有用户补充或纠正，先保持次数用于核对观察，不自动据此减量。" : needsStabilityFocus
      ? `上次后段幅度保持为 ${Math.round(previousRetention)}%，本次先减少两次重复。`
      : latestReadyReport
        ? "历史记录较稳定，本次保持相同目标用于纵向比较。"
        : "尚无已确认历史，本次先建立个人基线。",
    source: latestReadyReport ? "confirmed-history" : "default-policy",
  });
}

export function createPostWorkoutDecision({ analysis, reminders = [] }) {
  if (analysis?.status !== "ready") {
    return Object.freeze({
      status: "refused",
      headline: analysis?.status === "insufficient-visibility"
        ? "画面不足，本次不生成训练建议"
        : "没有完整动作，本次不生成训练建议",
      nextAction: "先调整固定侧面机位，确保肩、髋、膝和脚踝持续入镜。",
      evidence: {},
      memoryProposal: null,
    });
  }

  const retention = analysis.amplitudeRetentionPercent;
  const needsStabilityFocus = Number.isFinite(retention)
    && retention < DEFAULT_POLICY.amplitudeThresholdPercent;
  const nextTargetRepCount = needsStabilityFocus
    ? Math.max(4, analysis.repCount - 2)
    : analysis.repCount;

  return Object.freeze({
    status: "ready",
    headline: needsStabilityFocus
      ? "后半段幅度下降，下一次先稳定再加量"
      : "本次幅度较稳定，下一次保持目标复测",
    nextAction: needsStabilityFocus
      ? `下一次先以 ${nextTargetRepCount} 次为目标，只在连续下降时提醒。`
      : `下一次保持 ${nextTargetRepCount} 次和同一机位，用于纵向比较。`,
    nextTargetRepCount,
    evidence: {
      repCount: analysis.repCount,
      amplitudeRetentionPercent: retention,
      reminderCount: reminders.length,
    },
    memoryProposal: reminders.length
      ? {
          category: "training-focus",
          value: "优先保持后半段动作幅度",
          reason: `本次后段幅度保持为 ${Math.round(retention)}%，受控策略触发 ${reminders.length} 次提醒。`,
          status: "proposed",
        }
      : null,
  });
}

export function evaluateReminderPolicy({ reps, baselineRepCount, policy }) {
  const baselinePeakLift = median(reps.slice(0, baselineRepCount).map((rep) => rep.peakLift));
  if (!baselinePeakLift || !Number.isFinite(baselinePeakLift)) {
    return { observations: [], reminders: [] };
  }

  const observations = [];
  const reminders = [];
  let consecutiveDropCount = 0;
  let lastReminderAt = Number.NEGATIVE_INFINITY;

  reps.forEach((rep, index) => {
    const retentionPercent = Math.round((rep.peakLift / baselinePeakLift) * 100);
    const belowThreshold = index >= baselineRepCount
      && retentionPercent < policy.amplitudeThresholdPercent;
    consecutiveDropCount = belowThreshold ? consecutiveDropCount + 1 : 0;
    observations.push({
      repNumber: index + 1,
      timestampMs: rep.peakTimestampMs,
      retentionPercent,
      belowThreshold,
    });

    const cooldownComplete = rep.peakTimestampMs - lastReminderAt >= policy.cooldownMs;
    if (consecutiveDropCount >= policy.consecutiveDeviations && cooldownComplete) {
      reminders.push({
        kind: "amplitude-drop",
        repNumber: index + 1,
        timestampMs: rep.peakTimestampMs,
        retentionPercent,
        cueText: policy.cueText,
      });
      lastReminderAt = rep.peakTimestampMs;
      consecutiveDropCount = 0;
    }
  });

  return { observations, reminders };
}
