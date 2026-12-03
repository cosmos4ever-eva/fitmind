export function describeMotionReport(report) {
  if (report.status === "insufficient-visibility") {
    return {
      title: "这段视频还看不清完整动作",
      summary: "系统没有持续看到髋、膝和脚踝，因此没有判断动作表现。",
      nextStep: "请固定机位，从身体侧面拍摄，并确保腰部到脚踝始终在画面中，再重新分析。",
      badge: "需要重拍",
      badgeClass: "risk-muted",
      takeaways: [],
    };
  }

  if (report.status === "insufficient-motion") {
    return {
      title: "这段视频里没有识别到完整的一组动作",
      summary: "系统看到了身体关键点，但没有连续看到“屈膝前收、伸膝抬腿、屈膝回收”的完整过程。",
      nextStep: "请只保留一个连续动作片段，避免起身、调整机位或其他动作，再重新分析。",
      badge: "需要换片段",
      badgeClass: "risk-muted",
      takeaways: [],
    };
  }

  const retention = report.amplitudeRetentionPercent;
  const hasClearAmplitudeDrop = retention < 75;
  const hasSomeAmplitudeDrop = retention >= 75 && retention < 90;
  const hasTorsoChange = report.maxTorsoDriftDegrees >= 8;

  const amplitudeTitle = hasClearAmplitudeDrop
    ? "后半程抬腿幅度明显下降"
    : hasSomeAmplitudeDrop
      ? "后半程抬腿幅度略有下降"
      : "后半程抬腿幅度保持稳定";

  const stabilityTitle = hasTorsoChange
    ? "上半身稳定性需要留意"
    : "上半身整体保持稳定";

  let conclusionTitle = "这次练习整体稳定，可以作为个人基线";
  let nextStep = "如果体感也正常，可以把这次复盘保存为个人基线。以后训练时，FitMind 会用它比较动作是否发生变化。";

  if ((hasClearAmplitudeDrop || hasSomeAmplitudeDrop) && hasTorsoChange) {
    conclusionTitle = "后半程动作一致性下降，建议先放慢节奏";
    nextStep = "回看后半段的标记片段。如果高度下降和上半身移动同时出现，下次可以放慢节奏或减少次数。";
  } else if (hasClearAmplitudeDrop || hasSomeAmplitudeDrop) {
    conclusionTitle = hasClearAmplitudeDrop
      ? "后半程维持动作幅度有些吃力"
      : "后半程动作幅度开始变小，需要留意";
    nextStep = "回看后半段的标记片段。如果当时也感到吃力，下次可以放慢节奏或适当减少次数。";
  } else if (hasTorsoChange) {
    conclusionTitle = "这次最需要注意的是上半身稳定性";
    nextStep = "先回看标记片段，排除机位变化。如果确实是身体移动，下次放慢节奏，尽量保持躯干朝向不变。";
  }

  return {
    title: conclusionTitle,
    summary: "",
    nextStep,
    badge: "分析完成",
    badgeClass: "risk-low",
    takeaways: [
      {
        label: "动作次数",
        title: `本次完成 ${report.repCount} 次`,
      },
      { label: "后半程", title: amplitudeTitle },
      {
        label: "上半身", title: stabilityTitle,
        evidence: `画面中，躯干朝向相对前半程最大变化约 ${Math.round(report.maxTorsoDriftDegrees)}°。`,
        suggestion: hasTorsoChange
          ? "先回看确认机位没有移动；如果是身体晃动，下次尝试放慢节奏，留意躯干朝向是否更稳定。"
          : "下次继续留意躯干朝向，用同一机位比较能否保持稳定。",
      },
    ],
  };
}
