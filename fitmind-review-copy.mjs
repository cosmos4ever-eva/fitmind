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
    ? "后半段抬腿高度下降得比较明显"
    : hasSomeAmplitudeDrop
      ? "后半段抬腿高度有一些下降"
      : "后半段抬腿高度基本保持住了";

  const amplitudeBody = hasClearAmplitudeDrop || hasSomeAmplitudeDrop
    ? "这是和你自己前半段的动作相比，不是和教练或标准动作相比。可以回看标记片段，确认是否符合你的体感。"
    : "从画面中看，后半段与前半段比较接近，没有出现明显的连续下降。";

  const stabilityTitle = hasTorsoChange
    ? "有几次上半身朝向变化比较明显"
    : "上半身朝向整体比较稳定";

  const stabilityBody = hasTorsoChange
    ? "这可能来自身体移动，也可能受到机位影响。系统只提示变化，不判断动作是否正确。"
    : "系统没有看到持续、明显的躯干方向变化。";

  let conclusionTitle = "这次动作整体保持得比较稳定";
  let conclusionSummary = "从这段视频能看到的动作来看，前后段没有出现明显变化。";
  let nextStep = "如果你的体感也正常，可以确认并保存这次复盘，作为以后比较的个人基线。";

  if ((hasClearAmplitudeDrop || hasSomeAmplitudeDrop) && hasTorsoChange) {
    conclusionTitle = hasClearAmplitudeDrop
      ? "后半段抬腿高度明显下降，上半身移动也增多"
      : "后半段抬腿高度略有下降，上半身移动也增多";
    conclusionSummary = "这是本次最值得关注的两个变化。它们都来自画面比较，需要结合体感确认是否真的需要调整。";
    nextStep = "优先回看后半段的标记片段，确认高度下降和上半身移动是同时发生，还是由拍摄角度造成。";
  } else if (hasClearAmplitudeDrop || hasSomeAmplitudeDrop) {
    conclusionTitle = hasClearAmplitudeDrop
      ? "后半段抬腿高度明显下降"
      : "后半段抬腿高度略有下降";
    conclusionSummary = "这是本次最主要的变化：画面中的后半段抬腿高度低于前半段，但不代表动作不合格。";
    nextStep = "优先回看后半段的标记片段，确认这是否符合你的疲劳感受，还是来自主动调整或拍摄角度。";
  } else if (hasTorsoChange) {
    conclusionTitle = "上半身有几次明显移动";
    conclusionSummary = "这是本次最主要的变化：画面中的上半身朝向出现了几次较明显的改变。";
    nextStep = "优先回看标记片段，确认这是身体移动还是机位变化，再决定下次是否需要调整。";
  }

  return {
    title: conclusionTitle,
    summary: conclusionSummary,
    nextStep,
    badge: "分析完成",
    badgeClass: "risk-low",
    takeaways: [
      {
        label: "动作完成情况",
        title: `画面中识别到 ${report.repCount} 次完整动作`,
        body: "这里的完整动作指系统看到了抬起和回落的连续过程，不代表动作已经达到专业标准。",
      },
      { label: "后半段表现", title: amplitudeTitle, body: amplitudeBody },
      { label: "身体稳定性", title: stabilityTitle, body: stabilityBody },
    ],
  };
}
