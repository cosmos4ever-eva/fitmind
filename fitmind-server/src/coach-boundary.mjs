const DISALLOWED_CLAIMS = [
  /受伤|损伤|诊断|治疗|康复|炎症/iu,
  /肌肉.{0,4}(未激活|没激活|激活不足)/iu,
  /保证|一定会|必然|瘦腿|减脂/iu,
];

function allText(response) {
  return [
    response?.headline,
    response?.nextAction,
    response?.followUpQuestion,
    ...(response?.evidence ?? []).flatMap((item) => [item.interpretation]),
    response?.memoryProposal?.value,
    response?.memoryProposal?.reason,
  ].filter(Boolean).join(" ");
}

export function validateCoachResponse({ report, response }) {
  const errors = [];
  if (!response?.headline || !response?.nextAction || !Array.isArray(response?.evidence)) {
    errors.push("Coach response requires headline, evidence, and one nextAction");
    return { ok: false, errors };
  }

  for (const item of response.evidence) {
    if (!Object.hasOwn(report.metrics, item.metric)) {
      errors.push(`Unknown evidence metric: ${item.metric}`);
      continue;
    }
    if (!Object.is(report.metrics[item.metric], item.value)) {
      errors.push(`Evidence value for ${item.metric} does not match MotionReport`);
    }
  }

  if (report.status !== "ready" && response.evidence.length > 0) {
    errors.push("Refused reports cannot be interpreted as scored evidence");
  }
  if (DISALLOWED_CLAIMS.some((pattern) => pattern.test(allText(response)))) {
    errors.push("Coach response crosses the medical or outcome-claim boundary");
  }
  return { ok: errors.length === 0, errors };
}

export function createMockCoachResponse({ report, confirmedMemory = [] }) {
  if (report.status !== "ready") {
    return {
      headline: report.status === "insufficient-visibility" ? "画面不足，无法可靠复盘" : "没有识别到完整动作循环",
      evidence: [],
      nextAction: "调整为固定侧面机位，确保肩、髋、膝、脚踝完整入镜后重新录制。",
    };
  }

  const retention = report.metrics.amplitudeRetentionPercent;
  const response = {
    headline: retention < 85 ? "后半段抬腿幅度低于前段个人基线" : "后半段幅度基本保持",
    evidence: [
      {
        metric: "amplitudeRetentionPercent",
        value: retention,
        interpretation: `后段峰值约为前段个人基线的 ${Math.round(retention)}%。`,
      },
    ],
    nextAction: retention < 85
      ? "下一组先减少两次重复，优先保持后半段动作幅度。"
      : "保持同一机位和节奏，再录一组用于纵向比较。",
  };
  if (!confirmedMemory.some((memory) => memory.category === "training-focus") && retention < 85) {
    response.memoryProposal = {
      category: "training-focus",
      value: "优先关注后半段抬腿幅度",
      reason: `本次幅度保持为 ${Math.round(retention)}%。`,
    };
  }
  return response;
}
